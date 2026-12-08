"""API delle categorie di carcassa: ruoli, lettere ufficiali e flag attivo."""

import inspect
import unittest
from contextlib import contextmanager
from decimal import Decimal
from unittest.mock import patch

import mysql.connector
from fastapi import HTTPException
from pydantic import ValidationError

from saas import auth
from saas.main import (
    aggiorna_categoria_carcassa,
    crea_categoria_carcassa,
    elimina_categoria_carcassa,
    lista_categorie_carcassa,
    registra_ingresso_tracciato,
)
from saas.repositories import categorie_carcassa_repo, tracciabilita_repo
from saas.schemas import (
    CategoriaCarcassaCreate,
    CategoriaCarcassaUpdate,
    IngressoTracciatoCreate,
)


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


class CategorieCarcassaApiTests(unittest.TestCase):
    def test_ruoli_come_i_paesi(self):
        self.assertIs(
            inspect.signature(lista_categorie_carcassa).parameters["user"].default.dependency,
            auth.get_current_user,
        )
        self.assertEqual(_ruoli(crea_categoria_carcassa), ("admin", "operatore"))
        self.assertEqual(_ruoli(aggiorna_categoria_carcassa), ("admin", "operatore"))
        self.assertEqual(_ruoli(elimina_categoria_carcassa), ("admin",))
        with self.assertRaises(HTTPException) as rifiuto:
            inspect.signature(elimina_categoria_carcassa).parameters["user"].default.dependency(
                {"ruolo": "operatore", "tenant_id": 1}
            )
        self.assertEqual(rifiuto.exception.status_code, 403)

    def test_lettera_fuori_catalogo_viene_rifiutata(self):
        with self.assertRaises(ValidationError):
            CategoriaCarcassaCreate(codice="F", etichetta="Altro")
        categoria = CategoriaCarcassaCreate(codice=" a ", etichetta="  Bovino   adulto ")
        self.assertEqual(categoria.codice, "A")
        self.assertEqual(categoria.etichetta, "Bovino adulto")

    def test_elenco_ordinato_per_lettera_operativa(self):
        cursor = FakeCursor(lambda query, params: [
            (1, "V", "Vitello (fino a 8 mesi)", "Vitello", 1),
            (2, "A", "Bovino adulto", "Bovino", 0),
        ])

        with patch.object(categorie_carcassa_repo, "connection", _connessione(cursor)):
            elenco = lista_categorie_carcassa(user={"tenant_id": 7, "ruolo": "viewer"})

        query, params = cursor.statements[0]
        self.assertIn("ORDER BY FIELD(`codice`, 'V', 'Z', 'A', 'B', 'C', 'D', 'E')", query)
        self.assertEqual(params, (7,))
        self.assertEqual(elenco[0].codice, "V")
        self.assertTrue(elenco[0].attivo)
        self.assertFalse(elenco[1].attivo)
        self.assertEqual(elenco[1].categoria_articolo, "Bovino")

    def test_lettera_gia_presente_non_restituisce_la_traccia_sql(self):
        def handler(query, params):
            if query.startswith("INSERT"):
                raise mysql.connector.IntegrityError(
                    msg="Duplicate entry for key 'categorie_carcassa.uq_categorie_carcassa_tenant_codice'",
                    errno=1062,
                )
            return []

        cursor = FakeCursor(handler)
        with patch.object(categorie_carcassa_repo, "connection", _connessione(cursor)):
            with self.assertRaises(HTTPException) as creato:
                crea_categoria_carcassa(
                    CategoriaCarcassaCreate(codice="V", etichetta="Vitello"),
                    user={"tenant_id": 7, "ruolo": "operatore"},
                )

        self.assertEqual(creato.exception.status_code, 409)
        self.assertIn("già presente", str(creato.exception.detail))
        self.assertNotIn("Duplicate", str(creato.exception.detail))
        self.assertEqual(cursor.statements[0][1][3], "Vitello")

    def test_aggiorna_etichetta_e_flag_senza_rinominare_il_codice(self):
        cursor = FakeCursor(lambda query, params: [
            (4, "A", "Bovino adulto", "Bovino", 1),
        ])

        with patch.object(categorie_carcassa_repo, "connection", _connessione(cursor)):
            aggiornata = aggiorna_categoria_carcassa(
                4,
                CategoriaCarcassaUpdate(etichetta="Adulto da macello", attivo=False),
                user={"tenant_id": 7, "ruolo": "operatore"},
            )

        self.assertEqual(aggiornata.codice, "A")
        self.assertEqual(aggiornata.etichetta, "Adulto da macello")
        self.assertFalse(aggiornata.attivo)
        update = next(query for query, _params in cursor.statements if query.startswith("UPDATE"))
        self.assertNotIn("codice", update.lower().split("set", 1)[1])

    def test_categoria_di_un_altro_tenant_risponde_404(self):
        cursor = FakeCursor(lambda query, params: [])

        with patch.object(categorie_carcassa_repo, "connection", _connessione(cursor)):
            with self.assertRaises(HTTPException) as aggiornamento:
                aggiorna_categoria_carcassa(
                    4,
                    CategoriaCarcassaUpdate(attivo=False),
                    user={"tenant_id": 7, "ruolo": "operatore"},
                )
            with self.assertRaises(HTTPException) as cancellazione:
                elimina_categoria_carcassa(4, user={"tenant_id": 7, "ruolo": "admin"})

        self.assertEqual(aggiornamento.exception.status_code, 404)
        self.assertEqual(cancellazione.exception.status_code, 404)
        self.assertTrue(all(params[0] == 7 for _query, params in cursor.statements))

    def test_ingresso_rifiuta_lettera_disattivata(self):
        def handle(query, params):
            if query.startswith("SELECT s.id, s.denominazione FROM soggetti s"):
                return [(1, "Fornitore")]
            if query.startswith("SELECT id, unita_misura FROM articoli"):
                return [(3, "kg")]
            if "LEFT JOIN categorie" in query:
                return [(3, "Bovino")]
            if "FROM categorie_carcassa" in query:
                return [(0,)]
            return []

        cursor = FakeCursor(handle)
        conn = FakeConnection(cursor)

        @contextmanager
        def fake_connection():
            yield conn

        riga = type(
            "Riga",
            (),
            {"articolo_id": 3, "quantita": Decimal("8.250"), "categoria_bovina": "A"},
        )()
        with patch.object(tracciabilita_repo, "connection", fake_connection):
            with self.assertRaises(tracciabilita_repo.CategoriaCarcassaNonAttiva):
                tracciabilita_repo.registra_ingresso(
                    tenant_id=7,
                    data="2026-12-08",
                    numero_ddt="DDT-1",
                    fornitore_id=1,
                    righe=[riga],
                )

        self.assertEqual(conn.commits, 0)
        self.assertEqual(conn.rollbacks, 1)
        self.assertFalse(
            any(query.startswith("INSERT INTO lotti") for query, _params in cursor.statements)
        )

    def test_ingresso_disattivato_risponde_422(self):
        payload = IngressoTracciatoCreate(
            data="2026-12-08",
            numero_ddt="DDT-1",
            fornitore_id=1,
            righe=[{"articolo_id": 3, "quantita": "8.250", "categoria_bovina": "A"}],
        )
        with patch(
            "saas.main.tracciabilita_repo.registra_ingresso",
            side_effect=tracciabilita_repo.CategoriaCarcassaNonAttiva(
                "La categoria di carcassa scelta non è attiva."
            ),
        ):
            with self.assertRaises(HTTPException) as rifiuto:
                registra_ingresso_tracciato(payload, {"tenant_id": 7, "ruolo": "operatore"})

        self.assertEqual(rifiuto.exception.status_code, 422)
        self.assertIn("non è attiva", rifiuto.exception.detail)
