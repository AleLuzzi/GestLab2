"""Account terminale, PIN operatore e scritture anagrafiche riservate all'admin."""

import inspect
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from saas import auth
from saas.main import (
    crea_articolo,
    login,
    rettifica_lotto_tracciato,
    registra_lavorazione_tracciata,
)
from saas.repositories import tenant_repo
from saas.schemas import LoginRequest
from saas.services import login_guard, postazione, sessioni
from core.repositories import dipendenti as dipendenti_repo


def _ruoli(endpoint):
    return inspect.signature(endpoint).parameters["user"].default.dependency.ruoli_ammessi


def _richiesta(host="203.0.113.20"):
    from types import SimpleNamespace
    return SimpleNamespace(client=SimpleNamespace(host=host))


class TerminaleAccessTests(unittest.TestCase):
    def test_terminal_token_cannot_call_the_gestion_and_can_open_the_station(self):
        token = auth.create_token("banco@example.com", 4, "terminale", "access")
        credenziali = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)
        with self.assertRaises(HTTPException) as negato:
            auth.get_current_user(credenziali)
        self.assertEqual(negato.exception.status_code, 403)
        self.assertIn("operatori del banco", negato.exception.detail)

        sessione = auth.get_terminale(credenziali)
        self.assertEqual(sessione["ruolo"], "terminale")
        self.assertEqual(sessione["tenant_id"], 4)

    def test_terminal_login_with_remember_opens_a_long_station_session(self):
        utente = {
            "id": 3,
            "tenant_id": 4,
            "email": "banco@example.com",
            "password_hash": "hash",
            "ruolo": "terminale",
            "attivo": 1,
        }
        payload = LoginRequest(
            email="banco@example.com",
            password="Terminale123",
            ricorda_postazione=True,
        )
        with patch.object(tenant_repo, "trova_utente_by_email", return_value=utente), \
                patch.object(auth, "verify_password", return_value=True), \
                patch.object(sessioni, "apri_sessione", return_value=("access", "refresh")) as apri:
            risposta = login(payload, _richiesta())

        self.assertEqual(risposta.ruolo, "terminale")
        self.assertEqual(apri.call_args.kwargs["ambito"], "terminale")
        self.assertEqual(apri.call_args.kwargs["giorni_refresh"], auth.TERMINALE_REFRESH_DAYS)

    def test_admin_remember_flag_stays_an_office_session(self):
        utente = {
            "id": 1,
            "tenant_id": 4,
            "email": "admin@example.com",
            "password_hash": "hash",
            "ruolo": "admin",
            "attivo": 1,
        }
        payload = LoginRequest(
            email="admin@example.com",
            password="Admin12345",
            ricorda_postazione=True,
        )
        with patch.object(tenant_repo, "trova_utente_by_email", return_value=utente), \
                patch.object(auth, "verify_password", return_value=True), \
                patch.object(sessioni, "apri_sessione", return_value=("access", "refresh")) as apri:
            risposta = login(payload, _richiesta())

        self.assertEqual(risposta.ruolo, "admin")
        self.assertEqual(apri.call_args.kwargs["ambito"], "utente")
        self.assertIsNone(apri.call_args.kwargs["giorni_refresh"])

    def test_anagrafiche_and_rettifiche_are_admin_only_while_work_stays_open(self):
        self.assertEqual(_ruoli(crea_articolo), ("admin",))
        self.assertEqual(_ruoli(rettifica_lotto_tracciato), ("admin",))
        self.assertEqual(_ruoli(registra_lavorazione_tracciata), ("admin", "operatore"))


class PinTests(unittest.TestCase):
    def setUp(self):
        self.previous = login_guard.pin_guard
        login_guard.pin_guard = login_guard.LoginGuard(finestra_secondi=900)

    def tearDown(self):
        login_guard.pin_guard = self.previous

    def test_fifth_failure_locks_the_operator_and_a_correct_pin_opens_the_session(self):
        utente = {
            "id": 3,
            "tenant_id": 4,
            "email": "banco@example.com",
            "ruolo": "terminale",
        }
        record = {
            "id": 12,
            "nome": "Marco",
            "cognome": "Rossi",
            "pin_hash": auth.hash_password("1234"),
        }
        with patch.object(dipendenti_repo, "trova_pin", return_value=record):
            for _ in range(5):
                with self.assertRaises(HTTPException) as errore:
                    postazione.sblocca(utente, 12, "0000", "198.51.100.8")
                self.assertEqual(errore.exception.status_code, 401)
            with self.assertRaises(HTTPException) as blocco:
                postazione.sblocca(utente, 12, "1234", "198.51.100.8")
        self.assertEqual(blocco.exception.status_code, 429)

        login_guard.pin_guard = login_guard.LoginGuard(finestra_secondi=900)
        with patch.object(dipendenti_repo, "trova_pin", return_value=record), \
                patch.object(sessioni, "apri_sessione", return_value=("access", "refresh")) as apri:
            access, refresh, nome = postazione.sblocca(utente, 12, "1234", "198.51.100.9")

        self.assertEqual((access, refresh, nome), ("access", "refresh", "Marco Rossi"))
        self.assertEqual(apri.call_args.kwargs["ambito"], "operatore")
        self.assertEqual(apri.call_args.kwargs["dipendente_id"], 12)
        self.assertEqual(apri.call_args.kwargs["nome_operatore"], "Marco Rossi")

    def test_disconnect_requires_an_admin_password_of_the_same_tenant(self):
        refresh = auth.create_token(
            "banco@example.com", 4, "terminale", "refresh", jti="jti-postazione"
        )
        admin = {"id": 1, "email": "admin@example.com", "password_hash": auth.hash_password("Admin12345")}
        with patch.object(tenant_repo, "elenca_admin_attivi", return_value=[admin]), \
                patch.object(sessioni, "chiudi_sessione") as chiudi:
            with self.assertRaises(HTTPException) as negato:
                postazione.disconnetti(4, "sbagliata1", refresh, "203.0.113.21")
            self.assertEqual(negato.exception.status_code, 401)
            chiudi.assert_not_called()
            postazione.disconnetti(4, "Admin12345", refresh, "203.0.113.21")
        chiudi.assert_called_once_with(refresh)


if __name__ == "__main__":
    unittest.main()
