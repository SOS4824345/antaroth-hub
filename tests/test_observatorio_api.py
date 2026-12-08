"""Prove the Observatório policies using disposable Supabase Auth and REST only."""
from argparse import ArgumentParser
from base64 import urlsafe_b64decode
import json
import os
from pathlib import Path
import sys
import time
import unittest
from uuid import UUID, uuid4

from test_supabase_pilot import Fixture, ROOT, eblis

OBSERVER_IDENTIFIER = "alice@antaroth.invalid"
OBSERVE = "/rest/v1/rpc/antaroth_observe_sheets"
SHEETS = "/rest/v1/antaroth_sheets"
HISTORY = "/rest/v1/antaroth_sheet_versions"
WRITE = "/rest/v1/rpc/antaroth_write_sheet"
CHARACTERS = ("eblis", "nyara", "lexoh")


def session_id(access_token):
    claim_part = access_token.split(".")[1]
    claims = json.loads(urlsafe_b64decode(claim_part + "=" * (-len(claim_part) % 4)))
    return claims["session_id"]


def observe(fixture, token):
    return fixture.api(OBSERVE, "POST", {}, token)


def write_payload(character, document):
    return {"p_character_id": character, "p_expected_revision": 0,
            "p_operation_id": str(uuid4()), "p_schema_version": 1,
            "p_document": document, "p_reason": "save"}


def synthetic_sheets():
    martyr = eblis("Anotação fictícia para validação.")
    martyr["resources"].update(level=4, life=18, corruption=4)
    martyr["attributes"].update(FOR=2, AGI=2, VIG=3, SEN=1)
    martyr["overrides"].update(lifeMax=24, corruptionMax=12, defense=14, dodge=16)
    martyr["entries"] = [{
        "id": "observatorio-runa", "category": "rune", "name": "Runa de teste",
        "description": "Descrição demonstrativa de uma runa.", "quantity": 1, "spaces": 1,
        "remainingUses": 1, "maxUses": 3,
    }]
    nyara = {
        "nyaraVersion": 1, "resources": {"level": 3, "life": 22, "corruption": 2},
        "attributes": dict(FOR=1, AGI=3, VIG=2, INT=3, SEN=2, CAR=1),
        "overrides": dict(lifeMax=26, corruptionMax=14, defense=13, dodge=16,
                          block=None, bp=None, speed=None, inventory=None),
        "skills": {"medicina": {"attribute": "INT", "trained": True}},
        "entries": [
            {"id": "observatorio-item", "kind": "item", "name": "Item de teste",
             "quantity": 1, "spaces": 1, "description": "Registro fictício.", "uses": None, "maximum": None},
            {"id": "observatorio-recurso", "kind": "resource", "name": "Recurso de teste",
             "quantity": 1, "spaces": 1, "description": "Registro fictício.", "uses": 2, "maximum": 4},
        ],
        "notes": "Ficha demonstrativa da Nyara.", "conditions": "",
    }
    lexoh = {
        **nyara, "lexohVersion": 1, "resources": {"level": 6, "life": 11, "corruption": 5},
        "overrides": {**nyara["overrides"], "lifeMax": 19, "corruptionMax": 12, "defense": 15, "dodge": 18},
        "mist": {"balance": 2, "maximum": None, "sentinels": None, "spentTurn": 0, "reactionUsed": False, "uses": {}},
        "vigorByLevel": {}, "dodgeMode": "class", "opportunityDice": None,
        "notes": "Ficha demonstrativa do Lexo’h.", "conditions": "Condição fictícia para testar a leitura.",
    }
    del lexoh["nyaraVersion"]
    return {"eblis": martyr, "nyara": nyara, "lexoh": lexoh}


def prepare_observatory(fixture):
    """Seed through the player save RPC, then grant the disposable observer."""
    samples = synthetic_sheets()
    players = {}
    for character, document in samples.items():
        identifier = character + "@antaroth.invalid"
        user, password = fixture.create_confirmed_user(identifier)
        if fixture.link(character, user) != character:
            raise RuntimeError("Vínculo da ficha fictícia recusado.")
        status, account = fixture.login(identifier, password)
        if status != 200:
            raise RuntimeError("Entrada da conta fictícia recusada.")
        status, saved = fixture.api(WRITE, "POST", write_payload(character, document), account["access_token"])
        if status != 200 or saved.get("status") != "saved":
            raise RuntimeError(f"Fixture recusou salvar {character}: HTTP {status}, {saved.get('message')}.")
        players[character] = {"id": user, "password": password, "identifier": identifier}
    observer, password = fixture.create_confirmed_user(OBSERVER_IDENTIFIER)
    fixture.sql(f"""
        insert into antaroth_private.observatory_operator (user_id) values ('{UUID(observer)}');
        insert into antaroth_private.sheet_read_grants (reader_id, character_id)
        select '{UUID(observer)}', character_id from public.antaroth_sheets where access_enabled;
    """)
    return {"url": fixture.url, "publishableKey": fixture.anon, "identifier": OBSERVER_IDENTIFIER,
            "accountId": observer, "password": password, "players": players}


class ObservatoryApiTest(unittest.TestCase):
    def test_authenticated_projection_and_account_isolation(self):
        with Fixture() as fixture:
            configuration = prepare_observatory(fixture)
            observer = configuration["accountId"]
            owner = configuration["players"]["eblis"]
            stranger_id, stranger_password = fixture.create_confirmed_user("visitante@antaroth.invalid")
            self.assertEqual(fixture.login(OBSERVER_IDENTIFIER, str(uuid4()))[0], 400)
            self.assertEqual(fixture.api("/auth/v1/signup", "POST", {
                "email": "uninvited@antaroth.invalid", "password": str(uuid4())})[0], 422)

            _, player = fixture.login(owner["identifier"], owner["password"])
            _, stranger = fixture.login("visitante@antaroth.invalid", stranger_password)
            _, alice = fixture.login(OBSERVER_IDENTIFIER, configuration["password"])
            _, alice_second = fixture.login(OBSERVER_IDENTIFIER, configuration["password"])
            player_token, observer_token = player["access_token"], alice["access_token"]

            self.assertEqual(observe(fixture, None)[0], 401)
            self.assertEqual(observe(fixture, fixture.anon)[0], 401)
            self.assertEqual(observe(fixture, player_token)[0], 403)
            self.assertEqual(observe(fixture, stranger["access_token"])[0], 403)

            # A concessão isolada não transforma um jogador em observador.
            fixture.sql(f"""
                insert into antaroth_private.sheet_read_grants (reader_id, character_id)
                values ('{UUID(owner['id'])}', 'nyara'), ('{UUID(stranger_id)}', 'lexoh');
            """)
            self.assertEqual(observe(fixture, player_token)[0], 403)
            self.assertEqual(observe(fixture, stranger["access_token"])[0], 403)
            self.assertEqual(fixture.api(SHEETS + "?character_id=eq.nyara", token=player_token), (200, []))
            self.assertEqual(fixture.api(SHEETS, token=stranger["access_token"]), (200, []))
            self.assertEqual([row["character_id"] for row in fixture.api(SHEETS, token=player_token)[1]], ["eblis"])
            self.assertEqual(fixture.api(SHEETS, token=observer_token), (200, []))
            self.assertEqual(fixture.api(HISTORY, token=observer_token), (200, []))
            self.assertEqual(fixture.api("/rest/v1/observatory_operator", token=observer_token,
                                         **{"Accept-Profile": "antaroth_private"})[0], 406)

            status, snapshots = observe(fixture, observer_token)
            self.assertEqual(status, 200)
            self.assertEqual({row["character_id"] for row in snapshots}, set(CHARACTERS))
            for row in snapshots:
                self.assertEqual(set(row), {"character_id", "revision", "schema_version", "document", "updated_at"})
                self.assertEqual(row["revision"], 1)
                self.assertEqual(row["schema_version"], 1)
                self.assertIsNotNone(row["updated_at"])
                self.assertEqual(row["document"], synthetic_sheets()[row["character_id"]])

            for character in CHARACTERS:
                self.assertEqual(fixture.api(WRITE, "POST", write_payload(character, synthetic_sheets()[character]),
                                             observer_token)[0], 403)
            for table in (SHEETS, HISTORY):
                for method, data in (("PATCH", {"revision": 2}), ("POST", {"revision": 2}), ("DELETE", None)):
                    self.assertEqual(fixture.api(table + "?character_id=eq.eblis", method, data, observer_token)[0], 403)
            self.assertEqual(observe(fixture, observer_token), (200, snapshots))

            fixture.sql(f"""
                delete from antaroth_private.sheet_read_grants
                where reader_id = '{UUID(observer)}' and character_id = 'nyara';
            """)
            self.assertEqual({row["character_id"] for row in observe(fixture, observer_token)[1]}, {"eblis", "lexoh"})
            fixture.sql("update public.antaroth_sheets set access_enabled = false where character_id = 'lexoh';")
            self.assertEqual([row["character_id"] for row in observe(fixture, observer_token)[1]], ["eblis"])

            # Mesmo que um administrador configure por engano o titular, a RPC
            # rejeita o uso simultâneo como conta de jogador e de observador.
            fixture.sql(f"update antaroth_private.observatory_operator set user_id = '{UUID(owner['id'])}';")
            self.assertEqual(observe(fixture, player_token)[0], 403)
            fixture.sql(f"update antaroth_private.observatory_operator set user_id = '{UUID(observer)}';")

            claims = {"role": "authenticated", "sub": observer, "exp": int(time.time()) + 60}
            for invalid_id in (None, "invalid", str(uuid4()), session_id(player_token)):
                token = fixture.token({**claims, "session_id": invalid_id})
                self.assertEqual(observe(fixture, token)[0], 403)
            anonymous = fixture.token({**claims, "session_id": session_id(observer_token), "is_anonymous": True})
            self.assertEqual(observe(fixture, anonymous)[0], 403)
            expired = fixture.token({**claims, "exp": int(time.time()) - 120})
            self.assertEqual(observe(fixture, expired)[0], 401)

            self.assertEqual(fixture.api("/auth/v1/logout?scope=local", "POST", token=observer_token)[0], 204)
            self.assertEqual(observe(fixture, observer_token)[0], 403)
            self.assertEqual(observe(fixture, alice_second["access_token"])[0], 200)
            self.assertEqual(fixture.api(SHEETS, token=player_token)[0], 200)
            self.assertEqual(fixture.api(HISTORY + "?character_id=eq.eblis", token=player_token)[1][0]["revision"], 1)

            temporary_session = UUID(session_id(alice_second["access_token"]))
            fixture.sql(f"update auth.sessions set not_after = now() - interval '1 second' where id = '{temporary_session}';")
            self.assertEqual(observe(fixture, alice_second["access_token"])[0], 403)
            fixture.sql(f"update auth.sessions set not_after = null where id = '{temporary_session}';")

            fixture.sql(f"delete from antaroth_private.observatory_operator where user_id = '{UUID(observer)}';")
            self.assertEqual(observe(fixture, alice_second["access_token"])[0], 403)


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--serve", type=Path, metavar="PRIVATE_FIXTURE_CONFIG")
    options, rest = parser.parse_known_args()
    if options.serve:
        if options.serve.resolve().is_relative_to(ROOT):
            parser.error("Grave a configuração descartável fora do checkout.")
        with Fixture() as fixture:
            configuration = prepare_observatory(fixture)
            fd = os.open(options.serve, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "w") as target:
                json.dump(configuration, target)
            print("Fixture do Observatório disponível no arquivo privado indicado.", flush=True)
            try:
                while True:
                    time.sleep(1)
            except KeyboardInterrupt:
                pass
    else:
        unittest.main(argv=[sys.argv[0], *rest])
