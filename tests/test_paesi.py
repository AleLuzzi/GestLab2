"""API dei paesi: tenant, ruoli, nome e codice duplicati."""

import inspect
import unittest
from contextlib import contextmanager
from unittest.mock import patch

import mysql.connector
from fastapi import HTTPException
from pydantic import ValidationError

from saas import auth
from saas.main import aggiorna_paese, crea_paese, elimina_paese, lista_paesi
from saas.repositories import paesi_repo
from saas.schemas import PaeseCreate, PaeseUpdate


def _ruoli(endpoint):
    return inspect.signature(endpoint).parameters["user"].default.dependency.ruoli_ammessi


class FakeCursor:
    def __init__(self, handler):
        self.handler = handler
        self.rowcount = 1
        self.lastrowid = 15
        self.result = []
        self.statements = []

    def execute(self, query, params=None):
        self.statements.append((query, params))
        self.result = self.handler(query, params)
        self.rowcount = 1 if self.result else 0

    def fetchone(self):
        return self.result[0] if self.result else None

    def fetchall(self):
        return self.result


class FakeConnection:
    def __init__(self, cursor):
        self._cursor = cursor
        self.commits = 0
        self.rollbacks = 0

    def cursor(self):
        return self._cursor

    def commit(self):
        self.commits += 1

    def rollback(self):
        self.rollbacks += 1


def _connessione(cursor):
    @contextmanager
    def fake_connection():
        yield FakeConnection(cursor)

    return fake_connection


class PaesiApiTests(unittest.TestCase):
    def test_ruoli_come_le_categorie(self):
        self.assertIs(
            inspect.signature(lista_paesi).parameters["user"].default.dependency,
            auth.get_current_user,
        )
        self.assertEqual(_ruoli(crea_paese), ("admin", "operatore"))
        self.assertEqual(_ruoli(aggiorna_paese), ("admin", "operatore"))
        self.assertEqual(_ruoli(elimina_paese), ("admin",))
        with self.assertRaises(HTTPException) as rifiuto:
            inspect.signature(elimina_paese).parameters["user"].default.dependency(
                {"ruolo": "operatore", "tenant_id": 1}
            )
        self.assertEqual(rifiuto.exception.status_code, 403)

    def test_codice_viene_salvato_maiuscolo(self):
        paese = PaeseCreate(nome="  Spagna ", codice=" es ")
        self.assertEqual(paese.nome, "Spagna")
        self.assertEqual(paese.codice, "ES")
        with self.assertRaises(ValidationError):
            PaeseCreate(nome="Spagna", codice="E")

    def test_elenco_del_tenant_ordinato_per_nome(self):
        cursor = FakeCursor(lambda query, params: [
            (2, "Germania", "DE"),
            (1, "Italia", "IT"),
        ])

        with patch.object(paesi_repo, "connection", _connessione(cursor)):
            elenco = lista_paesi(user={"tenant_id": 7, "ruolo": "viewer"})

        query, params = cursor.statements[0]
        self.assertIn("ORDER BY nome", query)
        self.assertIn("tenant_id = %s", query)
        self.assertEqual(params, (7,))
        self.assertEqual(
            [(voce.nome, voce.codice) for voce in elenco],
            [("Germania", "DE"), ("Italia", "IT")],
        )

    def test_paese_di_un_altro_tenant_risponde_404(self):
        cursor = FakeCursor(lambda query, params: [])

        with patch.object(paesi_repo, "connection", _connessione(cursor)):
            with self.assertRaises(HTTPException) as aggiornamento:
                aggiorna_paese(
                    4,
                    PaeseUpdate(nome="Francia"),
                    user={"tenant_id": 7, "ruolo": "operatore"},
                )
            with self.assertRaises(HTTPException) as cancellazione:
                elimina_paese(4, user={"tenant_id": 7, "ruolo": "admin"})

        self.assertEqual(aggiornamento.exception.status_code, 404)
        self.assertEqual(cancellazione.exception.status_code, 404)
        self.assertTrue(all(params[0] == 7 for _query, params in cursor.statements))

    def test_nome_o_codice_duplicato_non_restituisce_la_traccia_sql(self):
        def handler(query, params):
            if query.startswith("INSERT") or query.startswith("UPDATE"):
                chiave = (
                    "uq_paesi_tenant_codice"
                    if params[1] == "IT"
                    else "uq_paesi_tenant_nome"
                )
                raise mysql.connector.IntegrityError(
                    msg=f"Duplicate entry for key 'paesi.{chiave}'",
                    errno=1062,
                )
            return [(4, "Italia", "IT")]

        cursor = FakeCursor(handler)
        with patch.object(paesi_repo, "connection", _connessione(cursor)):
            with self.assertRaises(HTTPException) as nome:
                crea_paese(
                    PaeseCreate(nome="Italia", codice="XX"),
                    user={"tenant_id": 7, "ruolo": "admin"},
                )
            with self.assertRaises(HTTPException) as codice:
                aggiorna_paese(
                    4,
                    PaeseUpdate(codice="IT"),
                    user={"tenant_id": 7, "ruolo": "operatore"},
                )

        self.assertEqual(nome.exception.status_code, 409)
        self.assertIn("nome", str(nome.exception.detail).lower())
        self.assertNotIn("Duplicate", str(nome.exception.detail))
        self.assertEqual(codice.exception.status_code, 409)
        self.assertIn("codice", str(codice.exception.detail).lower())
        self.assertNotIn("uq_paesi", str(codice.exception.detail))

    def test_elimina_paese_del_tenant(self):
        cursor = FakeCursor(lambda query, params: [(4,)])
        connessione = FakeConnection(cursor)

        @contextmanager
        def fake_connection():
            yield connessione

        with patch.object(paesi_repo, "connection", fake_connection):
            risposta = elimina_paese(4, user={"tenant_id": 7, "ruolo": "admin"})

        self.assertIsNone(risposta)
        self.assertEqual(
            cursor.statements[0][0],
            "DELETE FROM paesi WHERE tenant_id = %s AND id = %s",
        )
        self.assertEqual(cursor.statements[0][1], (7, 4))
        self.assertEqual(connessione.commits, 1)
