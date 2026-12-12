"""Exercise official native Supabase Auth and PostgREST in an isolated local fixture."""
from argparse import ArgumentParser
from base64 import urlsafe_b64encode
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from hashlib import sha256
from hmac import new as sign
import json
import os
from pathlib import Path
import secrets
from socket import socket
from subprocess import Popen, TimeoutExpired, run
import sys
from tempfile import TemporaryDirectory
import time
import unittest
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen
from uuid import UUID, uuid4


ROOT = Path(__file__).resolve().parents[1]
EBLIS_AUTH_IDENTIFIER = "eblis@antaroth.invalid"


def free_ports(*names):
    with ExitStack() as reservations:
        ports = {}
        for name in names:
            listener = reservations.enter_context(socket())
            listener.bind(("127.0.0.1", 0))
            ports[name] = listener.getsockname()[1]
        return ports


def call(url, method="GET", data=None, headers=None):
    supplied_headers = {"Content-Type": "application/json", **(headers or {})}
    body = json.dumps(data).encode() if data is not None else None
    request = Request(url, body, supplied_headers, method=method)
    try:
        response = urlopen(request, timeout=8)
    except HTTPError as error:
        response = error
    with response:
        content = response.read()
        return response.status, json.loads(content) if content else None


def wait_for(predicate):
    for _ in range(80):
        try:
            result = predicate()
            if result:
                return result
        except (ConnectionError, URLError):
            pass
        time.sleep(0.10)
    raise RuntimeError("Fixture local indisponível.")


class Fixture:
    def __enter__(self):
        self.cleanup = ExitStack()
        try:
            return self.start()
        except BaseException:
            self.cleanup.close()
            raise

    def __exit__(self, *_):
        self.cleanup.close()

    def start(self):
        state = self.cleanup.enter_context(TemporaryDirectory(prefix="antaroth-native-"))
        self.state = Path(state)
        self.cluster = self.state / "db"
        self.data_unavailable = self.state / "data-unavailable"
        self.socket = self.state / "socket"
        self.socket.mkdir(mode=0o700)
        self.ports = free_ports("gateway", "auth", "data", "postgres")
        self.url = f"http://127.0.0.1:{self.ports['gateway']}"
        self.pg = Path(os.environ["ANTAROTH_PG_BIN"])
        self.env = os.environ.copy()
        if extra := self.env.get("ANTAROTH_PG_LIBRARY_PATH"):
            self.env["LD_LIBRARY_PATH"] = extra
        self.secret = secrets.token_urlsafe(48)
        self.anon = self.token({"role": "anon", "exp": int(time.time()) + 3600})
        self.admin = self.token({"role": "service_role", "exp": int(time.time()) + 3600})

        run([self.pg / "initdb", "-D", self.cluster, "--auth-local=trust", "--auth-host=reject",
             "--username=postgres", "--encoding=UTF8", "--no-locale"],
            env=self.env, check=True, capture_output=True)
        pg_ctl = [self.pg / "pg_ctl", "-D", self.cluster]
        run([*pg_ctl, "-l", self.state / "postgres.log", "-o",
             f"-k {self.socket} -h '' -p {self.ports['postgres']}", "-w", "start"],
            env=self.env, check=True, capture_output=True)
        self.cleanup.callback(run, [*pg_ctl, "-m", "fast", "stop"],
                              env=self.env, capture_output=True)
        self.sql("""
            create role anon nologin;
            create role authenticated nologin;
            create role service_role nologin bypassrls;
            create role authenticator login noinherit;
            grant anon, authenticated, service_role to authenticator;
            create role supabase_auth_admin login;
            create schema auth authorization supabase_auth_admin;
            alter role supabase_auth_admin set search_path = auth, public;
            grant usage on schema auth to anon, authenticated, service_role;
        """)
        auth = os.environ["ANTAROTH_AUTH_BIN"]
        auth_env = {
            "API_EXTERNAL_URL": self.url + "/auth/v1",
            "GOTRUE_API_HOST": "127.0.0.1",
            "GOTRUE_API_PORT": str(self.ports["auth"]),
            "GOTRUE_DB_DRIVER": "postgres",
            "GOTRUE_DB_NAMESPACE": "auth",
            "GOTRUE_DB_MIGRATIONS_PATH": os.environ["ANTAROTH_AUTH_MIGRATIONS"],
            "GOTRUE_DB_DATABASE_URL": self.dsn("supabase_auth_admin"),
            "GOTRUE_SITE_URL": self.url,
            "GOTRUE_DISABLE_SIGNUP": "true",
            "GOTRUE_EXTERNAL_EMAIL_ENABLED": "true",
            "GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED": "false",
            "GOTRUE_MAILER_AUTOCONFIRM": "false",
            "GOTRUE_JWT_AUD": "authenticated",
            "GOTRUE_JWT_DEFAULT_GROUP_NAME": "authenticated",
            "GOTRUE_JWT_ADMIN_ROLES": "service_role",
            "GOTRUE_JWT_SECRET": self.secret,
            "GOTRUE_JWT_EXP": "90",
        }
        run([auth, "migrate"], env={**self.env, **auth_env}, check=True, capture_output=True)
        migrations = sorted((ROOT / "supabase" / "migrations").glob("*.sql"))
        for path in migrations:
            self.sql("", "-f", path)
            if path.name.endswith("_antaroth_sync_tables.sql"):
                # No Supabase hospedado, o papel interno não recebe USAGE em auth.
                self.sql("revoke usage on schema auth from antaroth_sync_writer;")
        self.process("auth", [auth, "serve"], auth_env)
        self.process("data", [os.environ["ANTAROTH_DATA_BIN"]], {
            "PGRST_DB_URI": self.dsn("authenticator"),
            "PGRST_DB_SCHEMAS": "public",
            "PGRST_DB_ANON_ROLE": "anon",
            "PGRST_JWT_SECRET": self.secret,
            "PGRST_SERVER_HOST": "127.0.0.1",
            "PGRST_SERVER_PORT": str(self.ports["data"]),
            "PGRST_OPENAPI_MODE": "disabled",
        })
        self.process("gateway", [sys.executable, ROOT / "tests" / "supabase_fixture_gateway.py",
                                 "--port", str(self.ports["gateway"]),
                                 "--auth", str(self.ports["auth"]),
                                 "--data", str(self.ports["data"]),
                                 "--data-unavailable", self.data_unavailable])
        wait_for(lambda: self.api("/auth/v1/health")[0] == 200)
        wait_for(lambda: self.api("/rest/v1/antaroth_sheets", token=self.anon)[0] == 401)
        return self

    def process(self, name, command, variables=None):
        log = self.cleanup.enter_context((self.state / (name + ".log")).open("wb"))
        process = Popen(command, env={**self.env, **(variables or {})}, stdout=log, stderr=log)
        self.cleanup.callback(self.stop, process)

    @staticmethod
    def stop(process):
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=8)
            except TimeoutExpired:
                process.kill()
                process.wait()

    def dsn(self, role):
        return f"postgres://{role}@/postgres?host={quote(str(self.socket), safe='')}&port={self.ports['postgres']}"

    def sql(self, command, *options):
        result = run([self.pg / "psql", "-XqAt", "-v", "ON_ERROR_STOP=1",
                      "-h", self.socket, "-p", str(self.ports["postgres"]), "-U", "postgres",
                      "-d", "postgres", *options], input=command, text=True,
                     env=self.env, check=True, stdout=-1, stderr=-1)
        return result.stdout.strip()

    def token(self, claims):
        def pack(value):
            return urlsafe_b64encode(json.dumps(value).encode()).decode().rstrip("=")
        message = pack({"alg": "HS256", "typ": "JWT"}) + "." + pack(claims)
        signature = sign(self.secret.encode(), message.encode(), sha256).digest()
        return message + "." + urlsafe_b64encode(signature).decode().rstrip("=")

    def api(self, path, method="GET", data=None, token=None, **extra_headers):
        headers = {"apikey": self.anon, **extra_headers}
        if token is not None:
            headers["Authorization"] = "Bearer " + token
        return call(self.url + path, method, data, headers)

    def create_confirmed_user(self, identifier):
        password = secrets.token_urlsafe(24)
        status, user = self.api("/auth/v1/admin/users", "POST", {
            "email": identifier, "password": password, "email_confirm": True,
        }, self.admin)
        if status != 200:
            raise RuntimeError(f"Criação administrativa recusada pela fixture HTTP {status}.")
        return str(user["id"]), password

    def link(self, character, user):
        if character not in ("eblis", "nyara", "lexoh", "luccis"):
            raise ValueError("Personagem fora da fixture.")
        return self.sql(f"""
            update public.antaroth_sheets set owner_id = '{UUID(user)}', access_enabled = true
            where character_id = '{character}' and owner_id is null returning character_id;
        """)

    def login(self, identifier, password):
        return self.api("/auth/v1/token?grant_type=password", "POST", {"email": identifier, "password": password})


def eblis(notes):
    return {
        "eblisVersion": 1, "identification": {"name": "Eblis"},
        "resources": {"level": 1, "life": None, "corruption": 0},
        "attributes": dict.fromkeys(("FOR", "AGI", "VIG", "INT", "SEN", "CAR"), 0),
        "vigorByLevel": {}, "skills": {}, "overrides": {}, "dogmas": {},
        "death": {"rounds": None, "painShellUsed": False, "occurrence": 0},
        "rites": {"heterodox": 0, "transmit": False}, "entries": [],
        "conditions": "", "notes": notes, "dodgeRule": "class",
    }


class SupabasePilotTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fixture = Fixture()
        cls.fixture.__enter__()
        cls.addClassCleanup(cls.fixture.__exit__, None, None, None)

    def test_password_access_atomic_write_and_history(self):
        local = self.fixture
        eblis_route = "/rest/v1/antaroth_sheets?character_id=eq.eblis"
        eblis_history = "/rest/v1/antaroth_sheet_versions?character_id=eq.eblis&order=revision"
        visitor_identifier = "visitor@antaroth.invalid"
        owner_id, owner_password = local.create_confirmed_user(EBLIS_AUTH_IDENTIFIER)
        visitor_id, visitor_password = local.create_confirmed_user(visitor_identifier)
        self.assertEqual(local.link("eblis", owner_id), "eblis")
        self.assertEqual(local.link("nyara", visitor_id), "nyara")
        self.assertEqual(local.api("/auth/v1/signup", "POST", {
            "email": "uninvited@antaroth.invalid", "password": str(uuid4())})[0], 422)
        self.assertEqual(local.api("/auth/v1/signup", "POST", {})[0], 422)
        bad_password = str(uuid4())
        self.assertEqual(local.login(EBLIS_AUTH_IDENTIFIER, bad_password)[0], 400)
        self.assertEqual(local.login("uninvited@antaroth.invalid", bad_password)[0], 400)
        owner_status, owner = local.login(EBLIS_AUTH_IDENTIFIER, owner_password)
        self.assertEqual(owner_status, 200)
        self.assertEqual(owner["user"]["id"], owner_id)
        visitor_status, visitor = local.login(visitor_identifier, visitor_password)
        self.assertEqual(visitor_status, 200)
        owner_token = owner["access_token"]
        visitor_token = visitor["access_token"]
        self.assertEqual(local.api(eblis_route, token=local.anon)[0], 401)
        self.assertEqual(local.api(eblis_route, token=visitor_token), (200, []))
        self.assertEqual(local.api(eblis_history, token=visitor_token), (200, []))
        self.assertEqual(local.api(eblis_route, "PATCH", {"revision": 10}, owner_token)[0], 403)
        self.assertEqual(local.api("/rest/v1/sheet_read_grants", token=owner_token,
                                   **{"Accept-Profile": "antaroth_private"})[0], 406)
        remote_status, sheets = local.api(eblis_route, token=owner_token)
        self.assertEqual(remote_status, 200)
        self.assertEqual((sheets[0]["revision"], sheets[0]["document"]), (0, None))

        def operation(base, data, reason):
            return {"p_character_id": "eblis", "p_expected_revision": base,
                    "p_operation_id": str(uuid4()), "p_schema_version": 1,
                    "p_document": data, "p_reason": reason}

        def write(payload, token=owner_token):
            return local.api("/rest/v1/rpc/antaroth_write_sheet", "POST", payload, token)

        initial = operation(0, eblis("Migração sintética"), "migrate")
        self.assertEqual(write(initial, visitor_token)[0], 403)
        self.assertEqual(write(initial)[1]["status"], "saved")
        self.assertEqual(write(initial)[1]["status"], "replay")
        self.assertEqual(write(operation(1, eblis(" "), "save"))[1]["message"], "EMPTY_SHEET_DOCUMENT")
        local.sql("""
            create function antaroth_private.fixture_history_failure()
            returns trigger language plpgsql as $$
            begin
                raise exception 'Fixture caused history failure';
            end
            $$;
            create trigger fixture_history_failure before insert on public.antaroth_sheet_versions
            for each row execute function antaroth_private.fixture_history_failure();
        """)
        try:
            self.assertEqual(write(operation(1, eblis("Falha sintética"), "save"))[0], 400)
            self.assertEqual(local.api(eblis_route, token=owner_token)[1][0]["revision"], 1)
            self.assertEqual(len(local.api(eblis_history, token=owner_token)[1]), 1)
        finally:
            local.sql("drop trigger fixture_history_failure on public.antaroth_sheet_versions;")
        both = [operation(1, eblis(f"Edição sintética {number}"), "save") for number in (1, 2)]
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(write, both))
        self.assertEqual(sorted(body["status"] for _, body in results), ["conflict", "saved"])
        self.assertEqual(local.api(eblis_history, token=visitor_token), (200, []))
        self.assertEqual(local.api(eblis_route, token=visitor_token), (200, []))
        _, history = local.api(eblis_history, token=owner_token)
        self.assertEqual([entry["revision"] for entry in history], [1, 2])
        restored = operation(2, history[0]["document"], "restore")
        self.assertEqual(write(restored)[1]["revision"], 3)
        _, history = local.api(eblis_history, token=owner_token)
        self.assertEqual([entry["revision"] for entry in history], [1, 2, 3])
        self.assertEqual(history[2]["document"], history[0]["document"])

        expiry = local.token({"role": "authenticated", "sub": owner_id, "exp": int(time.time()) - 120})
        self.assertEqual(local.api(eblis_route, token=expiry)[0], 401)
        refresh_route = "/auth/v1/token?grant_type=refresh_token"
        refresh_status, refreshed = local.api(refresh_route, "POST", {"refresh_token": owner["refresh_token"]})
        self.assertEqual(refresh_status, 200)
        self.assertEqual(local.api(eblis_route, token=refreshed["access_token"])[0], 200)
        self.assertEqual(local.api("/auth/v1/logout?scope=local", "POST", token=refreshed["access_token"])[0], 204)
        self.assertTrue(local.api(refresh_route, "POST", {"refresh_token": refreshed["refresh_token"]})[0] in (400, 401))
        self.assertEqual(local.login(EBLIS_AUTH_IDENTIFIER, owner_password)[0], 200)
        local.sql(f"""
            insert into antaroth_private.sheet_read_grants (reader_id, character_id)
            values ('{visitor_id}', 'eblis');
        """)
        self.assertEqual(local.api(eblis_history, token=visitor_token), (200, []))
        self.assertEqual(local.api(eblis_route, token=visitor_token), (200, []))
        self.assertEqual(write(operation(3, eblis("Sessão de leitura"), "save"), visitor_token)[0], 403)
        local.sql(f"""
            delete from antaroth_private.sheet_read_grants where reader_id = '{visitor_id}';
            select antaroth_private.transfer_sheet('eblis', '{owner_id}', '{visitor_id}', true, 'Troca sintética');
        """)
        self.assertEqual(len(local.api(eblis_history, token=visitor_token)[1]), 3)
        self.assertEqual(local.api(eblis_history, token=owner_token), (200, []))
        self.assertEqual(write(operation(3, eblis("Novo titular"), "save"), visitor_token)[1]["revision"], 4)


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--serve", type=Path, metavar="PRIVATE_FIXTURE_CONFIG")
    options, rest = parser.parse_known_args()
    if options.serve:
        if options.serve.resolve().is_relative_to(ROOT):
            parser.error("Grave a configuração descartável fora do checkout.")
        with Fixture() as fixture:
            user, password = fixture.create_confirmed_user(EBLIS_AUTH_IDENTIFIER)
            fixture.link("eblis", user)
            fd = os.open(options.serve, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "w") as config:
                json.dump({"url": fixture.url, "publishableKey": fixture.anon,
                           "password": password, "accountId": user}, config)
            print("Fixture HTTP disponível no arquivo indicado.", flush=True)
            try:
                while True:
                    time.sleep(1)
            except KeyboardInterrupt:
                pass
    else:
        unittest.main(argv=[sys.argv[0], *rest])
