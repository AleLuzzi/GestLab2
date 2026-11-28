import unittest
from contextlib import contextmanager
from decimal import Decimal
from unittest.mock import patch

from pydantic import ValidationError

from core.repositories import prodotti as prodotti_repo
from saas.main import menu
from saas.repositories import tracciabilita_repo
from saas.schemas import ArticoloCreate, ArticoloOut, ArticoloUpdate, ListinoArticoloOut


class FakeCursor:
    def __init__(self, row=None, rows=()):
        self.row = row
        self.rows = list(rows)
        self.query = None
        self.params = None
        self.statements = []

    def execute(self, query, params=None):
        self.query = query
        self.params = params
        self.statements.append((query, params))

    def fetchone(self):
        return self.row

    def fetchall(self):
        return self.rows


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


class CatalogoArticoliTests(unittest.TestCase):
    def test_ean_lookup_uses_article_and_bizerba_profile(self):
        cursor = FakeCursor(
            row=(12, "Salsiccia", "00234", "SAL01", "8001234567897", Decimal("12.50"), "kg")
        )

        @contextmanager
        def fake_connection():
            yield FakeConnection(cursor)

        with patch.object(prodotti_repo, "connection", fake_connection):
            article = prodotti_repo.trova_per_ean("8001234567897", tenant_id=7)

        self.assertIn("FROM articoli a LEFT JOIN articoli_bilancia b", cursor.query)
        self.assertNotIn("FROM prodotti", cursor.query)
        self.assertIn("a.tenant_id = %s", cursor.query)
        self.assertEqual(cursor.params, ("8001234567897", "8001234567897", 7, "8001234567897"))
        self.assertEqual(article["articolo_id"], 12)
        self.assertEqual(article["nome"], "Salsiccia")
        self.assertEqual(article["plu"], "00234")
        self.assertEqual(article["prezzo_unitario"], "12.50")

    def test_menu_reads_active_articles_and_optional_bizerba_plu(self):
        cursor = FakeCursor(rows=[("Hamburger", None)])

        @contextmanager
        def fake_connection():
            yield FakeConnection(cursor)

        with patch.object(prodotti_repo, "connection", fake_connection):
            items = prodotti_repo.prodotti_per_merceologia("Secondi", tenant_id=7)

        self.assertIn("FROM articoli a", cursor.query)
        self.assertIn("LEFT JOIN articoli_bilancia b", cursor.query)
        self.assertIn("a.attivo = 1", cursor.query)
        self.assertEqual(items, [{"prodotto": "Hamburger", "plu": ""}])
        self.assertEqual(cursor.params, ("Secondi", 7))

    def test_article_schemas_accept_shared_ean_and_price(self):
        create = ArticoloCreate(
            nome="Salsiccia",
            ean="8001234567897",
            prezzo_unitario="12.50",
        )
        update = ArticoloUpdate(
            nome="Salsiccia",
            unita_misura="kg",
            ean="8001234567897",
            prezzo_unitario="12.50",
        )

        self.assertEqual(create.prezzo_unitario, Decimal("12.50"))
        self.assertEqual(update.prezzo_unitario, Decimal("12.50"))
        self.assertIsNone(create.categoria_id)
        self.assertIsNone(update.categoria_id)

    def test_article_schemas_accept_category_id_and_keep_name_on_output(self):
        create = ArticoloCreate(nome="Salsiccia", categoria_id=4)
        update = ArticoloUpdate(nome="Salsiccia", unita_misura="kg", categoria_id=None)
        self.assertEqual(create.categoria_id, 4)
        self.assertIsNone(update.categoria_id)
        self.assertNotIn("categoria", ArticoloCreate.model_fields)
        self.assertNotIn("categoria", ArticoloUpdate.model_fields)

        articolo = ArticoloOut(
            id=1,
            nome="Salsiccia",
            categoria="Suino",
            categoria_id=4,
            unita_misura="kg",
            attivo=True,
            utilizzabile_come_input=True,
        )
        senza_categoria = ArticoloOut(
            id=2,
            nome="Sale",
            unita_misura="kg",
            attivo=True,
            utilizzabile_come_input=True,
        )
        listino = ListinoArticoloOut(
            id=1,
            nome="Salsiccia",
            categoria="Suino",
            categoria_id=4,
            unita_misura="kg",
            quantita_disponibile="1.000",
            lotti_disponibili=1,
            disponibile=True,
        )
        self.assertEqual(articolo.categoria, "Suino")
        self.assertEqual(articolo.categoria_id, 4)
        self.assertIsNone(senza_categoria.categoria)
        self.assertIsNone(senza_categoria.categoria_id)
        self.assertEqual(listino.categoria, "Suino")
        self.assertEqual(listino.categoria_id, 4)

        with self.assertRaises(ValidationError):
            ArticoloCreate(nome="Salsiccia", categoria_id=0)
        with self.assertRaises(ValidationError):
            ArticoloUpdate(nome="Salsiccia", unita_misura="kg", categoria_id="Suino")

    def test_article_schema_rejects_negative_price(self):
        with self.assertRaises(ValueError):
            ArticoloCreate(nome="Salsiccia", prezzo_unitario="-0.01")

    def test_update_preserves_catalog_fields_omitted_by_older_clients(self):
        cursor = FakeCursor(
            row=(12, "SAL01", "Salsiccia", "Preparati", "kg", "8001234567897",
                 Decimal("12.50"), 1, 1)
        )
        conn = FakeConnection(cursor)

        @contextmanager
        def fake_connection():
            yield conn

        with patch.object(tracciabilita_repo, "connection", fake_connection):
            article = tracciabilita_repo.aggiorna_articolo(
                7,
                12,
                "SAL01",
                "Salsiccia",
                4,
                "kg",
                True,
                ean=None,
                prezzo_unitario=None,
                ean_impostato=False,
                prezzo_impostato=False,
            )

        update_query, update_params = next(
            item for item in cursor.statements if item[0].startswith("UPDATE articoli")
        )
        self.assertIn("categoria_id = %s", update_query)
        self.assertEqual(update_params[2], 4)
        self.assertIn("ean = CASE WHEN %s THEN %s ELSE ean END", update_query)
        self.assertIn(
            "prezzo_unitario = CASE WHEN %s THEN %s ELSE prezzo_unitario END",
            update_query,
        )
        self.assertEqual(update_params[4:8], (0, None, 0, None))
        self.assertEqual(article["ean"], "8001234567897")
        self.assertEqual(article["prezzo_unitario"], "12.50")
        self.assertEqual(conn.commits, 1)


class ListinoOperativoTests(unittest.TestCase):
    def _listino(self, rows, solo_disponibili):
        cursor = FakeCursor(rows=rows)

        @contextmanager
        def fake_connection():
            yield FakeConnection(cursor)

        with patch.object(tracciabilita_repo, "connection", fake_connection):
            articoli = tracciabilita_repo.listino_operativo(
                7, solo_disponibili=solo_disponibili
            )
        return articoli, cursor

    def test_default_query_keeps_active_articles_with_a_sellable_lot(self):
        articoli, cursor = self._listino(
            [(3, "SAL", "Salsiccia", "Preparati", "kg", Decimal("10.90"), Decimal("0.250"), 1)],
            True,
        )

        self.assertIn("FROM articoli a LEFT JOIN lotti l", cursor.query)
        self.assertIn("LEFT JOIN categorie c", cursor.query)
        self.assertIn(
            "ON c.tenant_id = a.tenant_id AND c.id = a.categoria_id",
            cursor.query,
        )
        self.assertIn("ORDER BY COALESCE(c.nome, ''), a.nome, a.id", cursor.query)
        self.assertNotIn("articoli_bilancia", cursor.query)
        self.assertIn("a.attivo = 1", cursor.query)
        self.assertIn("l.attivo = 1", cursor.query)
        self.assertIn("l.quantita_disponibile > 0", cursor.query)
        self.assertIn("l.data_scadenza >= CURRENT_DATE", cursor.query)
        self.assertIn("HAVING COUNT", cursor.query)
        self.assertNotIn("data_tmc", cursor.query)
        self.assertEqual(cursor.params, (7,))
        self.assertEqual(articoli[0]["nome"], "Salsiccia")
        self.assertEqual(articoli[0]["prezzo_unitario"], "10.90")
        self.assertEqual(articoli[0]["quantita_disponibile"], "0.250")
        self.assertTrue(articoli[0]["disponibile"])
        self.assertEqual(articoli[0]["lotti_disponibili"], 1)

    def test_disabled_filter_includes_active_articles_without_stock(self):
        articoli, cursor = self._listino(
            [(4, None, "Pancetta", "  ", "kg", None, Decimal("0.000"), 0)],
            False,
        )

        self.assertNotIn("HAVING", cursor.query)
        self.assertIn("a.attivo = 1", cursor.query)
        self.assertIsNone(articoli[0]["categoria"])
        self.assertIsNone(articoli[0]["prezzo_unitario"])
        self.assertFalse(articoli[0]["disponibile"])
        self.assertEqual(articoli[0]["lotti_disponibili"], 0)

    def test_endpoint_uses_tenant_from_jwt_and_availability_filter(self):
        expected = [{"id": 3, "nome": "Salsiccia", "disponibile": True}]

        with patch.object(
            tracciabilita_repo, "listino_operativo", return_value=expected
        ) as listino:
            result = menu(solo_disponibili=False, user={"tenant_id": 7})

        self.assertEqual(result, expected)
        listino.assert_called_once_with(7, solo_disponibili=False)


if __name__ == "__main__":
    unittest.main()
