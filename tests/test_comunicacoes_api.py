"""Check communication persistence and access against disposable Auth/PostgREST."""
from concurrent.futures import ThreadPoolExecutor
import unittest
from uuid import UUID, uuid4

from test_observatorio_api import CHARACTERS, OBSERVER_IDENTIFIER, prepare_observatory
from test_supabase_pilot import Fixture


def rpc(fixture, name, data, token=None):
    return fixture.api("/rest/v1/rpc/antaroth_comms_" + name, "POST", data, token)


def message(kind, body, recipient=None, audience=None):
    return {
        "p_id": str(uuid4()), "p_kind": kind, "p_body": body, "p_recipient": recipient,
        "p_expected_audience": audience,
    }


class CommunicationsTest(unittest.TestCase):
    def test_persistence_privacy_and_idempotence(self):
        with Fixture() as fixture:
            config = prepare_observatory(fixture)
            _, observer = fixture.login(OBSERVER_IDENTIFIER, config["password"])
            observer = observer["access_token"]
            players = {
                name: fixture.login(user["identifier"], user["password"])[1]["access_token"]
                for name, user in config["players"].items()
            }
            _, visitor_password = fixture.create_confirmed_user("visitante@antaroth.invalid")
            visitor = fixture.login("visitante@antaroth.invalid", visitor_password)[1]["access_token"]
            sample = message("general", "Comunicado fictício.", audience=list(CHARACTERS))

            before = fixture.sql("""
                select jsonb_build_array(
                  (select jsonb_agg(s order by character_id) from public.antaroth_sheets s),
                  (select jsonb_agg(v order by character_id, revision) from public.antaroth_sheet_versions v)
                );
            """)
            for token, expected in ((None, 401), (fixture.anon, 401),
                                    (players["eblis"], 403), (visitor, 403)):
                for name, data in (("audience", {}), ("history", {}), ("send", sample),
                                   ("pin", {"p_id": sample["p_id"], "p_pinned": True})):
                    self.assertEqual(rpc(fixture, name, data, token)[0], expected, name)
            for token, expected in ((None, 401), (fixture.anon, 401), (visitor, 403), (observer, 403)):
                self.assertEqual(rpc(fixture, "inbox", {"p_character_id": "eblis"}, token)[0], expected)
                self.assertEqual(rpc(fixture, "read", {
                    "p_id": sample["p_id"], "p_character_id": "eblis"}, token)[0], expected)

            self.assertEqual(rpc(fixture, "audience", {}, observer),
                             (200, [{"character_id": name} for name in sorted(CHARACTERS)]))
            self.assertEqual(rpc(fixture, "history", {}, observer), (200, []))
            self.assertEqual(rpc(fixture, "send", message("individual", "Indisponível", "nacht"), observer)[0], 403)
            self.assertEqual(rpc(fixture, "send", message("individual", " \n ", "eblis"), observer)[0], 400)
            self.assertEqual(rpc(fixture, "send", message("individual", "a" * 361, "eblis"), observer)[0], 400)
            status, race = rpc(fixture, "send", dict(sample, p_expected_audience=["nyara"]), observer)
            self.assertEqual((status, race["message"]), (409, "COMMS_AUDIENCE_CHANGED"))
            self.assertEqual(rpc(fixture, "history", {}, observer), (200, []))

            private = {}
            for name in CHARACTERS:
                status, row = rpc(fixture, "send", message("individual", "Privada fictícia " + name, name), observer)
                self.assertEqual(status, 200)
                self.assertEqual(row["receipts"], [{"character_id": name, "read_at": None}])
                self.assertEqual(set(row), {"id", "kind", "body", "recipient", "created_at", "pinned", "receipts"})
                self.assertEqual(row["recipient"], name)
                private[name] = row["id"]

            with ThreadPoolExecutor(max_workers=2) as pool:
                results = list(pool.map(lambda _: rpc(fixture, "send", sample, observer), range(2)))
            self.assertEqual(results[0], results[1])
            status, collective = results[0]
            self.assertEqual(status, 200)
            self.assertEqual(rpc(fixture, "send", dict(sample, p_body="Outro texto"), observer)[0], 409)
            self.assertEqual(collective["receipts"], [{"character_id": name, "read_at": None} for name in sorted(CHARACTERS)])
            reminder = message("reminder", "Lembrete fictício.", "nyara")
            self.assertEqual(rpc(fixture, "send", reminder, observer)[0], 200)
            status, pinned = rpc(fixture, "pin", {"p_id": collective["id"], "p_pinned": True}, observer)
            self.assertEqual(status, 200)
            self.assertTrue(pinned["pinned"])

            for name, token in players.items():
                status, inbox = rpc(fixture, "inbox", {"p_character_id": name}, token)
                self.assertEqual(status, 200)
                self.assertEqual(inbox[0]["id"], collective["id"])
                self.assertTrue(inbox[0]["pinned"])
                expected = {collective["id"], private[name]}
                if name == "nyara":
                    expected.add(reminder["p_id"])
                self.assertEqual({row["id"] for row in inbox}, expected)
                self.assertTrue(all(row["read_at"] is None for row in inbox))
                self.assertEqual(set(inbox[0]), {"id", "kind", "body", "recipient", "created_at", "pinned", "read_at"})
                other = next(candidate for candidate in CHARACTERS if candidate != name)
                self.assertEqual(rpc(fixture, "inbox", {"p_character_id": other}, token)[0], 403)
                self.assertEqual(rpc(fixture, "read", {"p_character_id": other, "p_id": private[other]}, token)[0], 403)
                self.assertEqual(rpc(fixture, "read", {"p_character_id": name, "p_id": private[other]}, token)[0], 403)

            acknowledge = {"p_character_id": "nyara", "p_id": collective["id"]}
            status, receipt = rpc(fixture, "read", acknowledge, players["nyara"])
            self.assertEqual(status, 200)
            self.assertIsNotNone(receipt["read_at"])
            self.assertEqual(rpc(fixture, "read", acknowledge, players["nyara"]), (200, receipt))
            self.assertEqual(fixture.api("/auth/v1/logout?scope=local", "POST", {}, players["nyara"])[0], 204)
            self.assertEqual(rpc(fixture, "inbox", {"p_character_id": "nyara"}, players["nyara"])[0], 403)
            self.assertEqual(rpc(fixture, "read", acknowledge, players["nyara"])[0], 403)
            nyara = config["players"]["nyara"]
            players["nyara"] = fixture.login(nyara["identifier"], nyara["password"])[1]["access_token"]
            self.assertEqual(rpc(fixture, "inbox", {"p_character_id": "nyara"}, players["nyara"])[1][0]["read_at"],
                             receipt["read_at"])

            status, history = rpc(fixture, "history", {}, observer)
            self.assertEqual(status, 200)
            self.assertEqual(len(history), 5)
            self.assertEqual(history[0]["receipts"], [
                {"character_id": name, "read_at": receipt["read_at"] if name == "nyara" else None}
                for name in sorted(CHARACTERS)
            ])
            self.assertFalse(rpc(fixture, "pin", {"p_id": collective["id"], "p_pinned": False}, observer)[1]["pinned"])
            for token in (players["eblis"], observer):
                for table in ("comms_messages", "comms_receipts"):
                    path = f"/rest/v1/{table}"
                    self.assertEqual(fixture.api(path, token=token)[0], 404)
                    self.assertEqual(fixture.api(path, token=token, **{"Accept-Profile": "antaroth_private"})[0], 406)
                    self.assertEqual(fixture.api(path, "PATCH", {"body": "Inválido"}, token,
                                                 **{"Content-Profile": "antaroth_private"})[0], 406)

            after = fixture.sql("""
                select jsonb_build_array(
                  (select jsonb_agg(s order by character_id) from public.antaroth_sheets s),
                  (select jsonb_agg(v order by character_id, revision) from public.antaroth_sheet_versions v)
                );
            """)
            self.assertEqual(before, after)

            # A conta originalmente destinada à mensagem precisa continuar titular.
            replacement_id, replacement_password = fixture.create_confirmed_user("substituto@antaroth.invalid")
            fixture.sql(f"""
                select antaroth_private.transfer_sheet('lexoh', '{UUID(config["players"]["lexoh"]["id"])}',
                    '{UUID(replacement_id)}', true, 'Transferência fictícia para validação');
                delete from antaroth_private.sheet_read_grants where character_id = 'lexoh';
            """)
            new_owner = fixture.login("substituto@antaroth.invalid", replacement_password)[1]["access_token"]
            self.assertEqual(rpc(fixture, "inbox", {"p_character_id": "lexoh"}, new_owner), (200, []))
            self.assertEqual(rpc(fixture, "inbox", {"p_character_id": "lexoh"}, players["lexoh"])[0], 403)
            self.assertEqual(rpc(fixture, "read", {"p_character_id": "lexoh", "p_id": private["lexoh"]},
                                 players["lexoh"])[0], 403)
            self.assertEqual(rpc(fixture, "audience", {}, observer),
                             (200, [{"character_id": "eblis"}, {"character_id": "nyara"}]))
            self.assertEqual(rpc(fixture, "send", sample, observer)[1]["id"], collective["id"])
            self.assertEqual(rpc(fixture, "send", message("general", "Audiência mudou.", audience=list(CHARACTERS)),
                                 observer)[0], 409)

            self.assertEqual(fixture.api("/auth/v1/logout?scope=local", "POST", {}, observer)[0], 204)
            self.assertEqual(rpc(fixture, "history", {}, observer)[0], 403)
            self.assertEqual(rpc(fixture, "send", sample, observer)[0], 403)


if __name__ == "__main__":
    unittest.main()
