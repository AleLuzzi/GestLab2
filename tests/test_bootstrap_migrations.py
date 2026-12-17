import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from saas import bootstrap


class MigrationCursor:
    def __init__(self, applied=()):
        self.applied = list(applied)
        self.result = []
        self.statements = []

    def execute(self, query, params=None):
        self.statements.append((query, params))
        if query.startswith("SELECT `migration_id`"):
            self.result = [(migration,) for migration in self.applied]
        elif query.startswith("INSERT INTO `schema_migrations`"):
            self.applied.append(params[0])

    def fetchall(self):
        return self.result


class SchemaCursor:
    def __init__(self, columns, primary_keys):
        self.columns = columns
        self.primary_keys = primary_keys
        self.result = []

    def execute(self, query, params=None):
        if "information_schema.columns" in query:
            self.result = self.columns
        elif "information_schema.key_column_usage" in query:
            self.result = self.primary_keys
        else:
            raise AssertionError(f"Query inattesa: {query}")

    def fetchall(self):
        return self.result


class BootstrapMigrationsTests(unittest.TestCase):
    def test_explicit_migration_order_covers_every_sql_file(self):
        files = {
            path.name for path in Path(bootstrap.MIGRATIONS_DIR).glob("*.sql")
        }

        self.assertEqual(set(bootstrap.MIGRATION_ORDER), files)
        self.assertEqual(len(bootstrap.MIGRATION_ORDER), len(files))

    def test_rettifica_reason_migration_is_additive_and_recognized(self):
        migration = "20261108_motivo_rettifica_lotto.sql"
        sql = Path(bootstrap.MIGRATIONS_DIR, migration).read_text(encoding="utf-8")
        self.assertIn("ADD COLUMN `motivo`", sql)
        self.assertIn(migration, bootstrap.MIGRATION_ORDER)

        class MovementCursor:
            def __init__(self, columns):
                self.columns = columns
                self.result = []

            def execute(self, query, params=None):
                if query == "SHOW COLUMNS FROM `movimenti_lotto`":
                    self.result = [(column,) for column in self.columns]
                else:
                    raise AssertionError(f"Query inattesa: {query}")

            def fetchall(self):
                return self.result

        self.assertFalse(
            bootstrap._migrazione_gia_applicata(
                MovementCursor({"tipo", "quantita_delta"}), migration
            )
        )
        self.assertTrue(
            bootstrap._migrazione_gia_applicata(
                MovementCursor({"tipo", "quantita_delta", "motivo"}), migration
            )
        )

    def test_sales_migration_creates_and_recognizes_complete_aggregate(self):
        migration = "20261108_vendite.sql"
        self.assertIn(migration, bootstrap.MIGRATION_ORDER)
        sql = Path(bootstrap.MIGRATIONS_DIR, migration).read_text(encoding="utf-8")
        self.assertIn("CREATE TABLE IF NOT EXISTS `vendite`", sql)
        self.assertIn("CREATE TABLE IF NOT EXISTS `righe_vendita`", sql)

        class SalesCursor:
            def __init__(self, tables_exist=True, schema_complete=True):
                self.tables_exist = tables_exist
                self.schema_complete = schema_complete
                self.result = []

            def execute(self, query, params=None):
                if query.startswith("SELECT COUNT(*) FROM information_schema.tables"):
                    self.result = [(1 if self.tables_exist else 0,)]
                elif query == "SHOW COLUMNS FROM `vendite`":
                    columns = {
                        "tenant_id",
                        "numero",
                        "data_vendita",
                        "cliente_id",
                        "tipo_documento",
                    }
                    self.result = [(column,) for column in columns]
                elif query == "SHOW COLUMNS FROM `righe_vendita`":
                    columns = {
                        "tenant_id",
                        "vendita_id",
                        "lotto_id",
                        "articolo_id",
                        "quantita",
                        "unita_misura",
                        "prezzo_unitario",
                        "iva_percentuale",
                    }
                    self.result = [(column,) for column in columns]
                elif query == "SHOW CREATE TABLE `vendite`":
                    schema = (
                        "PRIMARY KEY (`ID`) "
                        "UQ_VENDITE_TENANT_ID UQ_VENDITE_TENANT_NUMERO "
                        "CHK_VENDITE_TIPO_DOCUMENTO FK_VENDITE_TENANT "
                        "FK_VENDITE_CLIENTE"
                    )
                    self.result = [
                        ("vendite", schema if self.schema_complete else "")
                    ]
                elif query == "SHOW CREATE TABLE `righe_vendita`":
                    schema = (
                        "PRIMARY KEY (`ID`) CHK_RIGHE_VENDITA_QUANTITA_PREZZO_IVA "
                        "FK_RIGHE_VENDITA_DOCUMENTO FK_RIGHE_VENDITA_LOTTO "
                        "FK_RIGHE_VENDITA_ARTICOLO"
                    )
                    self.result = [
                        ("righe_vendita", schema if self.schema_complete else "")
                    ]
                else:
                    raise AssertionError(f"Query inattesa: {query}")

            def fetchall(self):
                return self.result

            def fetchone(self):
                return self.result[0] if self.result else None

        self.assertFalse(
            bootstrap._migrazione_gia_applicata(
                SalesCursor(tables_exist=False), migration
            )
        )
        self.assertFalse(
            bootstrap._migrazione_gia_applicata(
                SalesCursor(schema_complete=False), migration
            )
        )
        self.assertTrue(bootstrap._migrazione_gia_applicata(SalesCursor(), migration))

    def test_tmc_migration_is_additive_and_recognized_only_when_complete(self):
        migration = "20261107_lotti_tmc.sql"
        sql = Path(bootstrap.MIGRATIONS_DIR, migration).read_text(encoding="utf-8")
        self.assertIn("ADD COLUMN `data_tmc` DATE NULL", sql)
        self.assertIn("CHECK (`data_scadenza` IS NULL OR `data_tmc` IS NULL)", sql)
        self.assertNotIn("UPDATE `lotti`", sql)

        class TmcSchemaCursor:
            def __init__(self, columns, create_table=""):
                self.columns = columns
                self.create_table = create_table
                self.result = []

            def execute(self, query, params=None):
                if query == "SHOW COLUMNS FROM `lotti`":
                    self.result = [(column,) for column in self.columns]
                elif query == "SHOW CREATE TABLE `lotti`":
                    self.result = [("lotti", self.create_table)]
                else:
                    raise AssertionError(f"Query inattesa: {query}")

            def fetchall(self):
                return self.result

            def fetchone(self):
                return self.result[0] if self.result else None

        self.assertFalse(
            bootstrap._migrazione_gia_applicata(
                TmcSchemaCursor({"data_scadenza"}), migration
            )
        )
        self.assertTrue(
            bootstrap._migrazione_gia_applicata(
                TmcSchemaCursor(
                    {"data_scadenza", "data_tmc"},
                    "CONSTRAINT `chk_lotti_data_scadenza_tmc` CHECK (...)",
                ),
                migration,
            )
        )

    def test_osa_tenant_migration_is_additive_and_recognized_only_when_complete(self):
        migration = "20261108_dati_osa_tenant.sql"
        self.assertIn(migration, bootstrap.MIGRATION_ORDER)
        sql = Path(bootstrap.MIGRATIONS_DIR, migration).read_text(encoding="utf-8")
        for column in (
            "osa_ragione_sociale",
            "osa_indirizzo",
            "osa_laboratorio",
            "osa_partita_iva",
        ):
            self.assertIn(f"ADD COLUMN `{column}`", sql)

        class OsaCursor:
            def __init__(self, columns):
                self.columns = columns
                self.result = []

            def execute(self, query, params=None):
                if query == "SHOW COLUMNS FROM `tenant`":
                    self.result = [(column,) for column in self.columns]
                else:
                    raise AssertionError(f"Query inattesa: {query}")

            def fetchall(self):
                return self.result

        required = {
            "osa_ragione_sociale",
            "osa_indirizzo",
            "osa_laboratorio",
            "osa_partita_iva",
        }
        self.assertFalse(
            bootstrap._migrazione_gia_applicata(
                OsaCursor(required - {"osa_laboratorio"}), migration
            )
        )
        self.assertTrue(
            bootstrap._migrazione_gia_applicata(OsaCursor(required), migration)
        )

    def test_work_recipe_migration_is_ordered_and_requires_column_and_foreign_key(self):
        migration = "20261108_lavorazioni_ricetta.sql"
        self.assertIn(migration, bootstrap.MIGRATION_ORDER)
        sql = Path(bootstrap.MIGRATIONS_DIR, migration).read_text(encoding="utf-8")
        self.assertIn("ADD COLUMN `ricetta_id`", sql)
        self.assertIn("REFERENCES `ricette` (`tenant_id`, `id`)", sql)

        class RecipeWorkCursor:
            def __init__(self, columns, create_table):
                self.columns = columns
                self.create_table = create_table
                self.result = []

            def execute(self, query, params=None):
                if query == "SHOW COLUMNS FROM `lavorazioni`":
                    self.result = [(column,) for column in self.columns]
                elif query == "SHOW CREATE TABLE `lavorazioni`":
                    self.result = [("lavorazioni", self.create_table)]
                else:
                    raise AssertionError(f"Query inattesa: {query}")

            def fetchall(self):
                return self.result

            def fetchone(self):
                return self.result[0] if self.result else None

        applied_schema = (
            "CONSTRAINT `fk_lavorazioni_ricetta` FOREIGN KEY (...) "
            "KEY `idx_lavorazioni_ricetta` (...)"
        )
        self.assertFalse(
            bootstrap._migrazione_gia_applicata(
                RecipeWorkCursor({"id"}, applied_schema), migration
            )
        )
        self.assertFalse(
            bootstrap._migrazione_gia_applicata(
                RecipeWorkCursor({"id", "ricetta_id"}, ""), migration
            )
        )
        self.assertTrue(
            bootstrap._migrazione_gia_applicata(
                RecipeWorkCursor({"id", "ricetta_id"}, applied_schema), migration
            )
        )

    def test_new_database_records_current_schema_as_migration_baseline(self):
        cursor = MigrationCursor()
        commits = []

        bootstrap._applica_migrazioni(
            cursor, lambda: commits.append(True), database_nuovo=True
        )

        self.assertEqual(cursor.applied, list(bootstrap.MIGRATION_ORDER))
        self.assertEqual(len(commits), len(bootstrap.MIGRATION_ORDER))
        self.assertFalse(
            any(query.startswith("ALTER TABLE") for query, _ in cursor.statements)
        )

    def test_existing_database_applies_each_pending_migration_in_order(self):
        cursor = MigrationCursor()
        commits = []

        with tempfile.TemporaryDirectory() as migrations_dir:
            for migration in bootstrap.MIGRATION_ORDER:
                Path(migrations_dir, migration).write_text(
                    f"SELECT '{migration}';\n", encoding="utf-8"
                )
            with patch.object(bootstrap, "MIGRATIONS_DIR", migrations_dir), patch.object(
                bootstrap, "_migrazione_gia_applicata", return_value=False
            ):
                bootstrap._applica_migrazioni(
                    cursor, lambda: commits.append(True)
                )

        executed = [
            query.split("'")[1]
            for query, params in cursor.statements
            if query.startswith("SELECT '")
        ]
        self.assertEqual(executed, list(bootstrap.MIGRATION_ORDER))
        self.assertEqual(cursor.applied, list(bootstrap.MIGRATION_ORDER))
        self.assertEqual(len(commits), len(bootstrap.MIGRATION_ORDER))

    def test_migration_execution_errors_are_not_marked_as_applied(self):
        class FailingCursor(MigrationCursor):
            def execute(self, query, params=None):
                if query.startswith("SELECT '"):
                    raise RuntimeError("migration failed")
                super().execute(query, params)

        cursor = FailingCursor()
        with tempfile.TemporaryDirectory() as migrations_dir:
            for migration in bootstrap.MIGRATION_ORDER:
                Path(migrations_dir, migration).write_text(
                    f"SELECT '{migration}';\n", encoding="utf-8"
                )
            with patch.object(bootstrap, "MIGRATIONS_DIR", migrations_dir), patch.object(
                bootstrap, "_migrazione_gia_applicata", return_value=False
            ):
                with self.assertRaisesRegex(RuntimeError, "migration failed"):
                    bootstrap._applica_migrazioni(cursor, lambda: None)

        self.assertEqual(cursor.applied, [])

    def test_schema_verification_accepts_required_columns_and_primary_keys(self):
        required = bootstrap._schema_richiesto()
        columns = [
            (table_name, column_name)
            for table_name, table_columns in required.items()
            for column_name in table_columns
        ]
        primary_keys = [(table_name,) for table_name in required]

        bootstrap._verifica_schema(SchemaCursor(columns, primary_keys))

    def test_schema_verification_rejects_missing_columns_or_primary_keys(self):
        required = bootstrap._schema_richiesto()
        table_name = next(iter(required))
        column_name = next(iter(required[table_name]))
        columns = [
            (name, column)
            for name, table_columns in required.items()
            for column in table_columns
            if (name, column) != (table_name, column_name)
        ]
        primary_keys = [(name,) for name in required if name != table_name]

        with self.assertRaisesRegex(
            RuntimeError,
            f"{table_name}: colonne mancanti|{table_name}: chiave primaria assente",
        ):
            bootstrap._verifica_schema(SchemaCursor(columns, primary_keys))


    def test_password_reset_migration_is_ordered_and_recognized_when_complete(self):
        migration = "20261114_password_reset.sql"
        self.assertEqual(
            bootstrap.MIGRATION_ORDER[bootstrap.MIGRATION_ORDER.index(migration) + 1],
            "20261114_refresh_token.sql",
        )
        sql = Path(bootstrap.MIGRATIONS_DIR, migration).read_text(encoding="utf-8")
        self.assertIn("CREATE TABLE IF NOT EXISTS `password_reset`", sql)
        self.assertIn("`token_hash` char(64)", sql)
        self.assertNotIn("password` varchar", sql)

        class ResetCursor:
            def __init__(self, exists=True, columns=None, schema=""):
                self.exists = exists
                self.columns = columns or set()
                self.schema = schema
                self.result = []

            def execute(self, query, params=None):
                if query.startswith("SELECT COUNT(*) FROM information_schema.tables"):
                    self.result = [(1 if self.exists else 0,)]
                elif query == "SHOW COLUMNS FROM `password_reset`":
                    self.result = [(column,) for column in self.columns]
                elif query == "SHOW CREATE TABLE `password_reset`":
                    self.result = [("password_reset", self.schema)]
                else:
                    raise AssertionError(f"Query inattesa: {query}")

            def fetchone(self):
                return self.result[0] if self.result else None

            def fetchall(self):
                return self.result

        required = {"utente_id", "token_hash", "scade_il", "usato_il"}
        complete = (
            "CONSTRAINT `fk_password_reset_utente` "
            "UNIQUE KEY `uq_password_reset_token`"
        )
        self.assertFalse(
            bootstrap._migrazione_gia_applicata(ResetCursor(exists=False), migration)
        )
        self.assertFalse(
            bootstrap._migrazione_gia_applicata(
                ResetCursor(columns=required - {"usato_il"}, schema=complete),
                migration,
            )
        )
        self.assertFalse(
            bootstrap._migrazione_gia_applicata(
                ResetCursor(columns=required, schema="PRIMARY KEY (`id`)"),
                migration,
            )
        )
        self.assertTrue(
            bootstrap._migrazione_gia_applicata(
                ResetCursor(columns=required, schema=complete), migration
            )
        )

    def test_refresh_token_migration_is_ordered_and_recognized_when_complete(self):
        migration = "20261114_refresh_token.sql"
        self.assertEqual(
            bootstrap.MIGRATION_ORDER[bootstrap.MIGRATION_ORDER.index(migration) + 1],
            "20261114_audit_log.sql",
        )
        sql = Path(bootstrap.MIGRATIONS_DIR, migration).read_text(encoding="utf-8")
        self.assertIn("CREATE TABLE IF NOT EXISTS `refresh_token`", sql)
        self.assertIn("`token_hash` char(64)", sql)
        self.assertIn("`famiglia` char(36)", sql)
        self.assertNotIn("`token` varchar", sql)

        class RefreshCursor:
            def __init__(self, exists=True, columns=None, schema=""):
                self.exists = exists
                self.columns = columns or set()
                self.schema = schema
                self.result = []

            def execute(self, query, params=None):
                if query.startswith("SELECT COUNT(*) FROM information_schema.tables"):
                    self.result = [(1 if self.exists else 0,)]
                elif query == "SHOW COLUMNS FROM `refresh_token`":
                    self.result = [(column,) for column in self.columns]
                elif query == "SHOW CREATE TABLE `refresh_token`":
                    self.result = [("refresh_token", self.schema)]
                else:
                    raise AssertionError(f"Query inattesa: {query}")

            def fetchone(self):
                return self.result[0] if self.result else None

            def fetchall(self):
                return self.result

        required = {
            "utente_id",
            "token_hash",
            "famiglia",
            "scade_il",
            "revocato_il",
        }
        complete = (
            "CONSTRAINT `fk_refresh_token_utente` "
            "UNIQUE KEY `uq_refresh_token_hash`"
        )
        self.assertFalse(
            bootstrap._migrazione_gia_applicata(RefreshCursor(exists=False), migration)
        )
        self.assertFalse(
            bootstrap._migrazione_gia_applicata(
                RefreshCursor(columns=required - {"revocato_il"}, schema=complete),
                migration,
            )
        )
        self.assertTrue(
            bootstrap._migrazione_gia_applicata(
                RefreshCursor(columns=required, schema=complete), migration
            )
        )

    def test_audit_log_migration_is_ordered_and_recognized_when_complete(self):
        migration = "20261114_audit_log.sql"
        self.assertEqual(
            bootstrap.MIGRATION_ORDER[bootstrap.MIGRATION_ORDER.index(migration) + 1],
            "20261114_tenant_not_null.sql",
        )
        sql = Path(bootstrap.MIGRATIONS_DIR, migration).read_text(encoding="utf-8")
        self.assertIn("CREATE TABLE IF NOT EXISTS `audit_log`", sql)
        self.assertIn("`utente_email` varchar(255)", sql)
        self.assertIn("'CANCELLAZIONE'", sql)
        self.assertIn("'RETTIFICA'", sql)

        class AuditCursor:
            def __init__(self, exists=True, columns=None, schema=""):
                self.exists = exists
                self.columns = columns or set()
                self.schema = schema
                self.result = []

            def execute(self, query, params=None):
                if query.startswith("SELECT COUNT(*) FROM information_schema.tables"):
                    self.result = [(1 if self.exists else 0,)]
                elif query == "SHOW COLUMNS FROM `audit_log`":
                    self.result = [(column,) for column in self.columns]
                elif query == "SHOW CREATE TABLE `audit_log`":
                    self.result = [("audit_log", self.schema)]
                else:
                    raise AssertionError(f"Query inattesa: {query}")

            def fetchone(self):
                return self.result[0] if self.result else None

            def fetchall(self):
                return self.result

        required = {
            "tenant_id",
            "utente_email",
            "azione",
            "entita",
            "entita_id",
            "dettaglio",
        }
        complete = (
            "CONSTRAINT `fk_audit_log_tenant` CONSTRAINT `chk_audit_log_azione`"
        )
        self.assertFalse(
            bootstrap._migrazione_gia_applicata(AuditCursor(exists=False), migration)
        )
        self.assertFalse(
            bootstrap._migrazione_gia_applicata(
                AuditCursor(columns=required - {"dettaglio"}, schema=complete),
                migration,
            )
        )
        self.assertTrue(
            bootstrap._migrazione_gia_applicata(
                AuditCursor(columns=required, schema=complete), migration
            )
        )

    def test_tenant_not_null_migration_is_skipped_when_constraints_exist(self):
        migration = "20261114_tenant_not_null.sql"
        self.assertEqual(
            bootstrap.MIGRATION_ORDER[bootstrap.MIGRATION_ORDER.index(migration) + 1],
            "20261128_categorie_articoli.sql",
        )
        statements = bootstrap._parse_sql_statements(
            Path(bootstrap.MIGRATIONS_DIR, migration).read_text(encoding="utf-8")
        )
        self.assertGreater(len(statements), 20)
        self.assertTrue(
            any("MODIFY COLUMN `tenant_id` bigint NOT NULL" in item for item in statements)
        )
        self.assertTrue(any("`fk_lotti_tenant`" in item for item in statements))
        self.assertTrue(any("`fk_righe_vendita_tenant`" in item for item in statements))

        class TenantCursor:
            def __init__(self, nullable=(), missing=()):
                self.nullable = set(nullable)
                self.missing = set(missing)
                self.executed = []
                self.result = [(0,)]

            def execute(self, query, params=None):
                if "IS_NULLABLE" in query:
                    self.result = [("YES" if params[0] in self.nullable else "NO",)]
                elif "table_constraints" in query:
                    self.result = [(0 if params[1] in self.missing else 1,)]
                elif "tenant_id IS NULL" in query:
                    self.result = [(2,)]
                else:
                    self.executed.append(query)
                    self.result = [(0,)]

            def fetchone(self):
                return self.result[0]

        completo = TenantCursor()
        self.assertTrue(bootstrap._migrazione_gia_applicata(completo, migration))
        self.assertFalse(
            bootstrap._migrazione_gia_applicata(
                TenantCursor(nullable={"reparti"}), migration
            )
        )
        self.assertFalse(
            bootstrap._migrazione_gia_applicata(
                TenantCursor(missing={"fk_lotti_tenant"}), migration
            )
        )

        incompleto = TenantCursor(missing={"fk_lotti_tenant"})
        for statement in statements:
            if bootstrap._effetto_vincolo_tenant_presente(incompleto, statement):
                continue
            if "fk_lotti_tenant" in statement:
                incompleto.execute(statement)
        self.assertEqual(len(incompleto.executed), 1)
        self.assertIn("fk_lotti_tenant", incompleto.executed[0])

        with self.assertRaisesRegex(RuntimeError, "reparti: 2 righe senza tenant_id"):
            bootstrap._prepara_tenant_obbligatorio(
                TenantCursor(),
                "ALTER TABLE `reparti` MODIFY COLUMN `tenant_id` bigint NOT NULL",
            )

    def test_categorie_migration_is_recognized_when_the_link_is_complete(self):
        migration = "20261128_categorie_articoli.sql"
        self.assertEqual(
            bootstrap.MIGRATION_ORDER[bootstrap.MIGRATION_ORDER.index(migration) + 1],
            "20261129_catalogo_agnello.sql",
        )
        sql = Path(bootstrap.MIGRATIONS_DIR, migration).read_text(encoding="utf-8")
        self.assertIn("CREATE TABLE IF NOT EXISTS `categorie`", sql)
        self.assertIn("fk_articoli_categoria", sql)
        self.assertIn("DROP TABLE IF EXISTS `merceologie`", sql)
        self.assertNotIn("articoli_bilancia", sql)

        class CategorieCursor:
            def __init__(
                self,
                categorie=True,
                merceologie=False,
                columns=None,
                indici=None,
                articoli="",
                categorie_sql="",
            ):
                self.categorie = categorie
                self.merceologie = merceologie
                self.columns = columns or set()
                self.indici = indici or set()
                self.articoli = articoli
                self.categorie_sql = categorie_sql
                self.one = (0,)
                self.rows = []

            def execute(self, query, params=None):
                if "information_schema.tables" in query:
                    presente = (
                        params[0] == "categorie"
                        and self.categorie
                        or params[0] == "merceologie"
                        and self.merceologie
                    )
                    self.one = (1 if presente else 0,)
                elif query == "SHOW COLUMNS FROM `articoli`":
                    self.rows = [(column,) for column in self.columns]
                elif query == "SHOW INDEX FROM `articoli`":
                    self.rows = [(None, None, nome) for nome in self.indici]
                elif query == "SHOW CREATE TABLE `articoli`":
                    self.one = ("articoli", self.articoli)
                elif query == "SHOW CREATE TABLE `categorie`":
                    self.one = ("categorie", self.categorie_sql)
                else:
                    raise AssertionError(f"Query inattesa: {query}")

            def fetchone(self):
                return self.one

            def fetchall(self):
                return self.rows

        completo = CategorieCursor(
            columns={"id", "tenant_id", "categoria_id"},
            indici={"idx_articoli_categoria"},
            articoli="CONSTRAINT `fk_articoli_categoria`",
            categorie_sql=(
                "UNIQUE KEY `uq_categorie_tenant_id` "
                "UNIQUE KEY `uq_categorie_tenant_nome` "
                "KEY `idx_categorie_tenant_nome` "
                "CONSTRAINT `fk_categorie_tenant`"
            ),
        )
        self.assertTrue(bootstrap._migrazione_gia_applicata(completo, migration))
        self.assertFalse(
            bootstrap._migrazione_gia_applicata(
                CategorieCursor(categorie=False), migration
            )
        )
        self.assertFalse(
            bootstrap._migrazione_gia_applicata(
                CategorieCursor(merceologie=True), migration
            )
        )
        self.assertFalse(
            bootstrap._migrazione_gia_applicata(
                CategorieCursor(
                    columns={"id", "categoria", "categoria_id"},
                    indici={"idx_articoli_categoria"},
                    articoli="CONSTRAINT `fk_articoli_categoria`",
                    categorie_sql=completo.categorie_sql,
                ),
                migration,
            )
        )

    def test_drop_merceologie_removes_referencing_foreign_keys_first(self):
        class VincoliCursor:
            def __init__(self):
                self.executed = []

            def execute(self, query, params=None):
                self.executed.append(query)

            def fetchone(self):
                return (1,)

            def fetchall(self):
                return [
                    ("tagli", "fk_tagli_merceologia"),
                    ("tagli", "fk_tagli_merceologia"),
                ]

        cursor = VincoliCursor()
        bootstrap._esegui_statement_migrazione(
            cursor, "DROP TABLE IF EXISTS `merceologie`"
        )
        self.assertEqual(
            cursor.executed[-2],
            "ALTER TABLE `tagli` DROP FOREIGN KEY `fk_tagli_merceologia`",
        )
        self.assertEqual(cursor.executed[-1], "DROP TABLE IF EXISTS `merceologie`")
        self.assertEqual(
            cursor.executed.count(
                "ALTER TABLE `tagli` DROP FOREIGN KEY `fk_tagli_merceologia`"
            ),
            1,
        )

    def test_catalogo_agnello_migration_is_idempotent_data(self):
        migration = "20261129_catalogo_agnello.sql"
        self.assertEqual(
            bootstrap.MIGRATION_ORDER[bootstrap.MIGRATION_ORDER.index(migration) + 1],
            "20261203_quinto_quarto_bovino.sql",
        )
        self.assertFalse(bootstrap._migrazione_gia_applicata(object(), migration))
        statements = bootstrap._parse_sql_statements(
            Path(bootstrap.MIGRATIONS_DIR, migration).read_text(encoding="utf-8")
        )
        self.assertEqual(len(statements), 2)
        sql = " ".join(statements)
        self.assertIn("INSERT INTO `categorie`", sql)
        self.assertIn("'Agnello'", sql)
        for codice in (
            "AGN-INTERO",
            "AGN-MEZZENA",
            "AGN-COLLO",
            "AGN-SPALLA",
            "AGN-PETTO",
            "AGN-CARRE",
            "AGN-SELLA",
            "AGN-COSCIOTTO",
            "AGN-STINCO",
        ):
            self.assertIn(codice, sql)
        self.assertEqual(sql.count("NOT EXISTS"), 2)
        self.assertIn("COUNT(DISTINCT `nome`) = 5", sql)

    def test_quinto_quarto_migration_seeds_all_tenants_idempotently(self):
        migration = "20261203_quinto_quarto_bovino.sql"
        self.assertEqual(
            bootstrap.MIGRATION_ORDER[bootstrap.MIGRATION_ORDER.index(migration) + 1],
            "20261203_denominazione_bovina.sql",
        )
        self.assertFalse(bootstrap._migrazione_gia_applicata(object(), migration))
        statements = bootstrap._parse_sql_statements(
            Path(bootstrap.MIGRATIONS_DIR, migration).read_text(encoding="utf-8")
        )
        self.assertEqual(len(statements), 2)
        sql = " ".join(statements)
        self.assertIn("FROM `tenant` AS `t`", sql)
        self.assertIn("`gia`.`nome` = 'Bovino'", sql)
        self.assertIn("CROSS JOIN", sql)
        for codice in (
            "BOV-FEGATO",
            "BOV-LINGUA",
            "BOV-GUANCIA",
            "BOV-CUORE",
            "BOV-ROGNONE",
            "BOV-TRIPPA",
            "BOV-ANIMELLE",
        ):
            self.assertIn(codice, sql)
        self.assertEqual(sql.count("NOT EXISTS"), 2)

    def test_etichette_carcassa_ue_aggiorna_solo_il_seme(self):
        migration = "20261217_etichette_carcassa_ue.sql"
        self.assertEqual(bootstrap.MIGRATION_ORDER[-1], migration)
        self.assertFalse(bootstrap._migrazione_gia_applicata(object(), migration))
        statements = bootstrap._parse_sql_statements(
            Path(bootstrap.MIGRATIONS_DIR, migration).read_text(encoding="utf-8")
        )
        self.assertEqual(len(statements), 5)
        sql = " ".join(statements)
        self.assertIn("Maschio non castrato (12-24 mesi)", sql)
        self.assertIn("Altra femmina (da 12 mesi)", sql)
        self.assertEqual(sql.count("`etichetta` = 'Bovino adulto'"), 5)


if __name__ == "__main__":
    unittest.main()
