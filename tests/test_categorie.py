"""API delle categorie articoli: tenant, ruoli e nome duplicato."""

import inspect
import unittest
from contextlib import contextmanager
from unittest.mock import patch

import mysql.connector
from fastapi import HTTPException

from saas import auth
from saas.main import aggiorna_categoria, crea_categoria, elimina_categoria, lista_categorie
from saas.repositories import categorie_repo
from saas.schemas import CategoriaCreate, CategoriaUpdate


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


class CategorieApiTests(unittest.TestCase):
    def test_ruoli_come_le_merceologie(self):
        self.assertIs(
            inspect.signature(lista_categorie).parameters["user"].default.dependency,
            auth.get_current_user,
        )
        self.assertEqual(_ruoli(crea_categoria), ("admin", "operatore"))
        self.assertEqual(_ruoli(aggiorna_categoria), ("admin", "operatore"))
        self.assertEqual(_ruoli(elimina_categoria), ("admin",))
        with self.assertRaises(HTTPException) as rifiuto:
            inspect.signature(elimina_categoria).parameters["user"].default.dependency(
                {"ruolo": "operatore", "tenant_id": 1}
            )
        self.assertEqual(rifiuto.exception.status_code, 403)

    def test_elenco_del_tenant_ordinato_per_nome(self):
        cursor = FakeCursor(lambda query, params: [(2, "Suino"), (1, "Bovino")])

        with patch.object(categorie_repo, "connection", _connessione(cursor)):
            elenco = lista_categorie(user={"tenant_id": 7, "ruolo": "viewer"})

        query, params = cursor.statements[0]
        self.assertIn("ORDER BY nome", query)
        self.assertIn("tenant_id = %s", query)
        self.assertEqual(params, (7,))
        self.assertEqual([voce.nome for voce in elenco], ["Suino", "Bovino"])

    def test_categoria_di_un_altro_tenant_risponde_404(self):
        cursor = FakeCursor(lambda query, params: [])

        with patch.object(categorie_repo, "connection", _connessione(cursor)):
            with self.assertRaises(HTTPException) as aggiornamento:
                aggiorna_categoria(
                    4,
                    CategoriaUpdate(nome="Vitello"),
                    user={"tenant_id": 7, "ruolo": "operatore"},
                )
            with self.assertRaises(HTTPException) as cancellazione:
                elimina_categoria(4, user={"tenant_id": 7, "ruolo": "admin"})

        self.assertEqual(aggiornamento.exception.status_code, 404)
        self.assertEqual(cancellazione.exception.status_code, 404)
        self.assertTrue(all(params[0] == 7 for _query, params in cursor.statements))
        self.assertNotIn("Duplicate", str(aggiornamento.exception.detail))

    def test_nome_duplicato_non_restituisce_la_traccia_sql(self):
        def handler(query, params):
            if query.startswith("INSERT") or query.startswith("UPDATE"):
                raise mysql.connector.IntegrityError(
                    msg="Duplicate entry '7-Suino' for key 'categorie.uq_categorie_tenant_nome'",
                    errno=1062,
                )
            return [(4, "Bovino")]

        cursor = FakeCursor(handler)
        with patch.object(categorie_repo, "connection", _connessione(cursor)):
            with self.assertRaises(HTTPException) as creazione:
                crea_categoria(
                    CategoriaCreate(nome="Suino"),
                    user={"tenant_id": 7, "ruolo": "admin"},
                )
            with self.assertRaises(HTTPException) as aggiornamento:
                aggiorna_categoria(
                    4,
                    CategoriaUpdate(nome="Suino"),
                    user={"tenant_id": 7, "ruolo": "operatore"},
                )

        for errore in (creazione.exception, aggiornamento.exception):
            self.assertEqual(errore.status_code, 409)
            testo = str(errore.detail)
            self.assertIn("nome", testo.lower())
            self.assertNotIn("Duplicate", testo)
            self.assertNotIn("uq_categorie", testo)
            self.assertNotIn("1062", testo)
        self.assertEqual(cursor.statements[0][1], (7, "Suino"))

    def test_delete_di_categoria_usata_da_un_articolo_e_rifiutato_dal_vincolo(self):
        def handler(query, params):
            if query.startswith("DELETE"):
                raise mysql.connector.IntegrityError(
                    msg=(
                        "Cannot delete or update a parent row: a foreign key constraint fails "
                        "(`data`.`articoli`, CONSTRAINT `fk_articoli_categoria` "
                        "FOREIGN KEY (`tenant_id`, `categoria_id`) "
                        "REFERENCES `categorie` (`tenant_id`, `id`) ON DELETE RESTRICT)"
                    ),
                    errno=1451,
                )
            return []

        cursor = FakeCursor(handler)
        connessione = FakeConnection(cursor)

        @contextmanager
        def fake_connection():
            yield connessione

        with patch.object(categorie_repo, "connection", fake_connection):
            with self.assertRaises(HTTPException) as cancellazione:
                elimina_categoria(4, user={"tenant_id": 7, "ruolo": "admin"})

        testo = str(cancellazione.exception.detail)
        self.assertEqual(cancellazione.exception.status_code, 409)
        self.assertIn("articolo", testo.lower())
        self.assertNotIn("Cannot delete", testo)
        self.assertNotIn("fk_articoli_categoria", testo)
        self.assertNotIn("1451", testo)
        self.assertEqual(
            [query for query, _params in cursor.statements],
            ["DELETE FROM categorie WHERE tenant_id = %s AND id = %s"],
        )
        self.assertEqual(connessione.commits, 0)
        self.assertEqual(connessione.rollbacks, 1)
