-- ============================================================================
-- GestLab2 Unified Database Schema (dev + SaaS)
-- 
-- Single-file initialization for both local development and cloud deployment.
-- Combines business tables and multi-tenant infrastructure in dependency order.
--
-- Idempotent: use `CREATE TABLE IF NOT EXISTS` to safely run multiple times.
-- Generated: 2026-09-11
-- ============================================================================

SET FOREIGN_KEY_CHECKS=0;

-- ---------------------------------------------------------------------------
-- 1. TENANT & AUTH LAYER (parents for all other tables)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `tenant` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `nome` varchar(255) COLLATE utf8mb4_general_ci NOT NULL,
  `piano` varchar(50) COLLATE utf8mb4_general_ci DEFAULT 'basic',
  `osa_ragione_sociale` varchar(255) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `osa_indirizzo` varchar(255) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `osa_laboratorio` varchar(255) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `osa_partita_iva` varchar(20) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `attivo` tinyint(1) DEFAULT 1,
  `creato_il` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `utenti` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `email` varchar(255) COLLATE utf8mb4_general_ci NOT NULL UNIQUE,
  `password_hash` varchar(255) COLLATE utf8mb4_general_ci NOT NULL,
  `ruolo` varchar(20) COLLATE utf8mb4_general_ci NOT NULL DEFAULT 'operatore',
  `attivo` tinyint(1) DEFAULT 1,
  `creato_il` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fk_utenti_tenant` (`tenant_id`),
  CONSTRAINT `fk_utenti_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenant` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `password_reset` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `utente_id` bigint NOT NULL,
  `token_hash` char(64) COLLATE utf8mb4_general_ci NOT NULL,
  `scade_il` datetime NOT NULL,
  `usato_il` datetime DEFAULT NULL,
  `creato_il` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_password_reset_token` (`token_hash`),
  KEY `fk_password_reset_utente` (`utente_id`),
  CONSTRAINT `fk_password_reset_utente` FOREIGN KEY (`utente_id`) REFERENCES `utenti` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `refresh_token` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `utente_id` bigint NOT NULL,
  `token_hash` char(64) COLLATE utf8mb4_general_ci NOT NULL,
  `famiglia` char(36) COLLATE utf8mb4_general_ci NOT NULL,
  `scade_il` datetime NOT NULL,
  `revocato_il` datetime DEFAULT NULL,
  `ambito` varchar(20) COLLATE utf8mb4_general_ci NOT NULL DEFAULT 'utente',
  `dipendente_id` int DEFAULT NULL,
  `creato_il` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_refresh_token_hash` (`token_hash`),
  KEY `idx_refresh_token_famiglia` (`famiglia`),
  KEY `fk_refresh_token_utente` (`utente_id`),
  CONSTRAINT `fk_refresh_token_utente` FOREIGN KEY (`utente_id`) REFERENCES `utenti` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `audit_log` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `utente_email` varchar(255) COLLATE utf8mb4_general_ci NOT NULL,
  `azione` varchar(20) COLLATE utf8mb4_general_ci NOT NULL,
  `entita` varchar(40) COLLATE utf8mb4_general_ci NOT NULL,
  `entita_id` varchar(64) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `dettaglio` varchar(1000) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `creato_il` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_audit_log_tenant` (`tenant_id`, `id`),
  CONSTRAINT `fk_audit_log_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenant` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_audit_log_azione` CHECK (`azione` IN ('CANCELLAZIONE', 'RETTIFICA'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------------
-- 2. PRINT INFRASTRUCTURE (depends on tenant)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `dispositivi_stampa` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `nome` varchar(255) COLLATE utf8mb4_general_ci NOT NULL,
  `token` varchar(255) COLLATE utf8mb4_general_ci NOT NULL UNIQUE,
  `stampante_dymo` varchar(255) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `stampante_termica` varchar(255) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `ultimo_heartbeat` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_dispositivi_tenant` (`tenant_id`),
  CONSTRAINT `fk_dispositivi_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenant` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `print_jobs` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `dispositivo_id` bigint NULL,
  `tipo` varchar(20) COLLATE utf8mb4_general_ci NOT NULL,
  `stato` varchar(20) COLLATE utf8mb4_general_ci NOT NULL DEFAULT 'pending',
  `payload` text COLLATE utf8mb4_general_ci NOT NULL,
  `creato_il` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `stampato_il` timestamp NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `fk_printjobs_tenant` (`tenant_id`),
  KEY `fk_printjobs_dispositivo` (`dispositivo_id`),
  CONSTRAINT `fk_printjobs_tenant` FOREIGN KEY (`tenant_id`) REFERENCES `tenant` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_printjobs_dispositivo` FOREIGN KEY (`dispositivo_id`) REFERENCES `dispositivi_stampa` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------------
-- 3. BUSINESS TABLES (multi-tenant, with tenant_id filtering)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `soggetti` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `denominazione` varchar(255) COLLATE utf8mb4_general_ci NOT NULL,
  `tipo_soggetto` varchar(20) COLLATE utf8mb4_general_ci NOT NULL DEFAULT 'azienda',
  `nome` varchar(100) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `cognome` varchar(100) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `partita_iva` varchar(20) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `codice_fiscale` varchar(20) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `indirizzo` varchar(255) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `numero_civico` varchar(20) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `cap` varchar(20) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `citta` varchar(100) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `provincia` varchar(100) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `paese` varchar(100) COLLATE utf8mb4_general_ci DEFAULT 'Italia',
  `email` varchar(255) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `telefono` varchar(30) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `codice_destinatario` varchar(7) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `pec` varchar(255) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `attivo` tinyint(1) NOT NULL DEFAULT 1,
  `creato_il` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `aggiornato_il` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_soggetti_tenant_id` (`tenant_id`, `id`),
  KEY `idx_soggetti_partita_iva` (`tenant_id`, `partita_iva`),
  CONSTRAINT `fk_soggetti_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `soggetti_ruoli` (
  `tenant_id` bigint NOT NULL,
  `soggetto_id` bigint NOT NULL,
  `ruolo` varchar(20) COLLATE utf8mb4_general_ci NOT NULL,
  PRIMARY KEY (`tenant_id`, `soggetto_id`, `ruolo`),
  CONSTRAINT `fk_soggetti_ruoli_soggetto` FOREIGN KEY (`tenant_id`, `soggetto_id`)
    REFERENCES `soggetti` (`tenant_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `fk_soggetti_ruoli_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `reparti` (
  `ID` int NOT NULL AUTO_INCREMENT,
  `reparto` varchar(15) DEFAULT NULL,
  `flag1_dip` int DEFAULT NULL,
  `flag2_prod` int DEFAULT NULL,
  `tenant_id` bigint NOT NULL,
  PRIMARY KEY (`ID`),
  UNIQUE KEY `uq_reparti_tenant_id` (`tenant_id`, `ID`),
  KEY `idx_reparti_tenant` (`tenant_id`),
  CONSTRAINT `fk_reparti_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `dipendenti` (
  `ID` int NOT NULL AUTO_INCREMENT,
  `nome` varchar(25) DEFAULT NULL,
  `cognome` varchar(25) DEFAULT NULL,
  `reparto` int DEFAULT NULL,
  `email` varchar(50) DEFAULT NULL,
  `pin_hash` varchar(255) COLLATE utf8mb4_general_ci DEFAULT NULL,
  `tenant_id` bigint NOT NULL,
  PRIMARY KEY (`ID`),
  UNIQUE KEY `uq_dipendenti_tenant_id` (`tenant_id`, `ID`),
  KEY `idx_dipendenti_reparto` (`tenant_id`, `reparto`),
  CONSTRAINT `fk_dipendenti_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_dipendenti_reparto` FOREIGN KEY (`tenant_id`, `reparto`)
    REFERENCES `reparti` (`tenant_id`, `ID`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `fornitori` (
  `ID` int NOT NULL AUTO_INCREMENT,
  -- Compatibility mirror; the canonical value is soggetti.denominazione.
  `azienda` varchar(50) DEFAULT NULL,
  `flag1_ing_merce` int DEFAULT NULL,
  `flag2_inventario` int NOT NULL,
  `tenant_id` bigint NOT NULL,
  `soggetto_id` bigint DEFAULT NULL,
  PRIMARY KEY (`ID`),
  KEY `idx_tenant_id` (`tenant_id`),
  UNIQUE KEY `uq_fornitori_tenant_id` (`tenant_id`, `ID`),
  UNIQUE KEY `uq_fornitori_soggetto` (`tenant_id`, `soggetto_id`),
  CONSTRAINT `fk_fornitori_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_fornitori_soggetto` FOREIGN KEY (`tenant_id`, `soggetto_id`)
    REFERENCES `soggetti` (`tenant_id`, `id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `categorie` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `nome` varchar(80) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_categorie_tenant_id` (`tenant_id`, `id`),
  UNIQUE KEY `uq_categorie_tenant_nome` (`tenant_id`, `nome`),
  KEY `idx_categorie_tenant_nome` (`tenant_id`, `nome`),
  CONSTRAINT `fk_categorie_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `paesi` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `nome` varchar(80) NOT NULL,
  `codice` char(2) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_paesi_tenant_id` (`tenant_id`, `id`),
  UNIQUE KEY `uq_paesi_tenant_nome` (`tenant_id`, `nome`),
  UNIQUE KEY `uq_paesi_tenant_codice` (`tenant_id`, `codice`),
  CONSTRAINT `fk_paesi_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_paesi_codice` CHECK (`codice` REGEXP '^[A-Z]{2}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `categorie_carcassa` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `codice` char(1) NOT NULL,
  `etichetta` varchar(80) NOT NULL,
  `categoria_articolo` varchar(20) NOT NULL,
  `attivo` tinyint(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_categorie_carcassa_tenant_id` (`tenant_id`, `id`),
  UNIQUE KEY `uq_categorie_carcassa_tenant_codice` (`tenant_id`, `codice`),
  CONSTRAINT `fk_categorie_carcassa_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_categorie_carcassa_codice` CHECK (
    `codice` IN ('V', 'Z', 'A', 'B', 'C', 'D', 'E')
  ),
  CONSTRAINT `chk_categorie_carcassa_articolo` CHECK (
    (`codice` = 'V' AND `categoria_articolo` = 'Vitello')
    OR (`codice` <> 'V' AND `categoria_articolo` = 'Bovino')
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

INSERT INTO `categorie_carcassa`
  (`tenant_id`, `codice`, `etichetta`, `categoria_articolo`)
SELECT `t`.`id`, `semi`.`codice`, `semi`.`etichetta`, `semi`.`categoria_articolo`
FROM `tenant` AS `t`
CROSS JOIN (
  SELECT 'V' AS `codice`, 'Vitello (fino a 8 mesi)' AS `etichetta`, 'Vitello' AS `categoria_articolo`
  UNION ALL SELECT 'Z', 'Vitellone (da 8 a 12 mesi)', 'Bovino'
  UNION ALL SELECT 'A', 'Maschio non castrato (12-24 mesi)', 'Bovino'
  UNION ALL SELECT 'B', 'Maschio non castrato (da 24 mesi)', 'Bovino'
  UNION ALL SELECT 'C', 'Maschio castrato (da 12 mesi)', 'Bovino'
  UNION ALL SELECT 'D', 'Femmina che ha già figliato', 'Bovino'
  UNION ALL SELECT 'E', 'Altra femmina (da 12 mesi)', 'Bovino'
) AS `semi`
WHERE NOT EXISTS (
  SELECT 1
  FROM `categorie_carcassa` AS `c`
  WHERE `c`.`tenant_id` = `t`.`id`
    AND `c`.`codice` = `semi`.`codice`
);

CREATE TABLE IF NOT EXISTS `articoli` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `codice` varchar(60) DEFAULT NULL,
  `nome` varchar(120) NOT NULL,
  `categoria_id` bigint DEFAULT NULL,
  `unita_misura` varchar(8) NOT NULL DEFAULT 'kg',
  `ean` varchar(32) DEFAULT NULL,
  `prezzo_unitario` decimal(12,2) DEFAULT NULL,
  `attivo` tinyint(1) NOT NULL DEFAULT 1,
  `utilizzabile_come_input` tinyint(1) NOT NULL DEFAULT 1,
  `creato_il` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_articoli_tenant_id` (`tenant_id`, `id`),
  UNIQUE KEY `uq_articoli_tenant_codice` (`tenant_id`, `codice`),
  UNIQUE KEY `uq_articoli_tenant_ean` (`tenant_id`, `ean`),
  KEY `idx_articoli_tenant_nome` (`tenant_id`, `nome`),
  KEY `idx_articoli_categoria` (`tenant_id`, `categoria_id`),
  CONSTRAINT `fk_articoli_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_articoli_categoria` FOREIGN KEY (`tenant_id`, `categoria_id`)
    REFERENCES `categorie` (`tenant_id`, `id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `ricette` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `nome` varchar(120) NOT NULL,
  `articolo_id` bigint NOT NULL,
  `resa_attesa` decimal(12,3) NOT NULL,
  `scarto_atteso` decimal(12,3) NOT NULL DEFAULT 0.000,
  `attiva` tinyint(1) NOT NULL DEFAULT 1,
  `giorni_vita` int unsigned DEFAULT NULL,
  `istruzioni_conservazione` varchar(1000) DEFAULT NULL,
  `istruzioni_cottura` varchar(1000) DEFAULT NULL,
  `creata_il` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ricette_tenant_id` (`tenant_id`, `id`),
  UNIQUE KEY `uq_ricette_tenant_nome` (`tenant_id`, `nome`),
  KEY `idx_ricette_articolo` (`tenant_id`, `articolo_id`),
  CONSTRAINT `fk_ricette_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ricette_articolo` FOREIGN KEY (`tenant_id`, `articolo_id`)
    REFERENCES `articoli` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `chk_ricette_quantita` CHECK (`resa_attesa` > 0 AND `scarto_atteso` >= 0),
  CONSTRAINT `chk_ricette_giorni_vita` CHECK (`giorni_vita` IS NULL OR `giorni_vita` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `ricetta_allergeni` (
  `tenant_id` bigint NOT NULL,
  `ricetta_id` bigint NOT NULL,
  `codice` varchar(32) NOT NULL,
  PRIMARY KEY (`tenant_id`, `ricetta_id`, `codice`),
  CONSTRAINT `fk_ricetta_allergeni_ricetta` FOREIGN KEY (`tenant_id`, `ricetta_id`)
    REFERENCES `ricette` (`tenant_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ricetta_allergeni_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `chk_ricetta_allergeni_codice` CHECK (`codice` IN (
    'glutine', 'crostacei', 'uova', 'pesce', 'arachidi', 'soia', 'latte',
    'frutta_a_guscio', 'sedano', 'senape', 'sesamo', 'solfiti', 'lupini',
    'molluschi'
  ))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `ricetta_ingredienti` (
  `tenant_id` bigint NOT NULL,
  `ricetta_id` bigint NOT NULL,
  `articolo_id` bigint NOT NULL,
  `posizione` int unsigned NOT NULL,
  `tipo_quantita` varchar(16) NOT NULL,
  `valore` decimal(12,3) NOT NULL,
  `obbligatorio` tinyint(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`tenant_id`, `ricetta_id`, `articolo_id`),
  UNIQUE KEY `uq_ricetta_ingredienti_posizione` (`tenant_id`, `ricetta_id`, `posizione`),
  KEY `idx_ricetta_ingredienti_articolo` (`tenant_id`, `articolo_id`),
  CONSTRAINT `fk_ricetta_ingredienti_ricetta` FOREIGN KEY (`tenant_id`, `ricetta_id`)
    REFERENCES `ricette` (`tenant_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ricetta_ingredienti_articolo` FOREIGN KEY (`tenant_id`, `articolo_id`)
    REFERENCES `articoli` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_ricetta_ingredienti_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `chk_ricetta_ingredienti_quantita` CHECK (
    `valore` > 0 AND
    (`tipo_quantita` = 'quantita' OR
     (`tipo_quantita` = 'percentuale' AND `valore` <= 100))
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `articoli_bilancia` (
  `tenant_id` bigint NOT NULL,
  `articolo_id` bigint NOT NULL,
  `reparto` varchar(11) DEFAULT NULL,
  `plu` varchar(5) DEFAULT NULL,
  -- Campo del tracciato Bizerba; il prezzo commerciale canonico è in articoli.prezzo_unitario.
  `prezzo1` int DEFAULT NULL,
  `prezzo2` varchar(1) DEFAULT NULL,
  `prezzo3` varchar(1) DEFAULT NULL,
  `prezzo4` varchar(1) DEFAULT NULL,
  `prezzo_straord` varchar(1) DEFAULT NULL,
  `gruppo_merc` varchar(1) DEFAULT NULL,
  `tara` varchar(1) DEFAULT NULL,
  `gg_cons_1` varchar(3) DEFAULT NULL,
  `gg_cons_2` varchar(1) DEFAULT NULL,
  `testo_agg_1` int DEFAULT NULL,
  `testo_agg_2` int DEFAULT NULL,
  `testo_agg_3` int DEFAULT NULL,
  `testo_agg_4` int DEFAULT NULL,
  `pz_x_scatola` int DEFAULT NULL,
  `peso_fisso` int DEFAULT NULL,
  `num_offerta` int DEFAULT NULL,
  `art_in_pubblic` int DEFAULT NULL,
  `sovrascritt_prezzo` int DEFAULT NULL,
  `stile_tracc` int DEFAULT NULL,
  `rich_stm_traccia` int DEFAULT NULL,
  `riga_1` varchar(55) DEFAULT NULL,
  `riga_2` varchar(41) DEFAULT NULL,
  `riga_3` varchar(32) DEFAULT NULL,
  `riga_4` varchar(5) DEFAULT NULL,
  `formato_1` int DEFAULT NULL,
  `formato_2` int DEFAULT NULL,
  `formato_3` int DEFAULT NULL,
  `formato_4` int DEFAULT NULL,
  `merceologia` varchar(20) DEFAULT NULL,
  `flag1_prod` int DEFAULT NULL,
  PRIMARY KEY (`tenant_id`, `articolo_id`),
  CONSTRAINT `fk_articoli_bilancia_articolo` FOREIGN KEY (`tenant_id`, `articolo_id`)
    REFERENCES `articoli` (`tenant_id`, `id`) ON DELETE CASCADE,
  CONSTRAINT `fk_articoli_bilancia_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `progressivi` (
  `prog_acq` int DEFAULT NULL,
  `prog_ven` int DEFAULT NULL,
  `tenant_id` bigint NOT NULL,
  PRIMARY KEY (`tenant_id`),
  CONSTRAINT `fk_progressivi_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------------
-- 4. TRACEABILITY TABLES
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `documenti_ingresso` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `data_ingresso` date NOT NULL,
  `numero_ddt` varchar(40) NOT NULL DEFAULT '',
  `fornitore` varchar(120) NOT NULL,
  `fornitore_id` bigint DEFAULT NULL,
  `creato_il` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_documenti_ingresso_tenant_id` (`tenant_id`, `id`),
  KEY `idx_documenti_ingresso_data` (`tenant_id`, `data_ingresso`),
  KEY `idx_documenti_ingresso_fornitore` (`tenant_id`, `fornitore_id`),
  CONSTRAINT `fk_documenti_ingresso_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_documenti_ingresso_fornitore` FOREIGN KEY (`tenant_id`, `fornitore_id`)
    REFERENCES `soggetti` (`tenant_id`, `id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `lavorazioni` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `data_lavorazione` date NOT NULL,
  `descrizione` varchar(255) NOT NULL DEFAULT '',
  `operatore_id` int DEFAULT NULL,
  `operatore` varchar(120) DEFAULT NULL,
  `ricetta_id` bigint DEFAULT NULL,
  `creato_il` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_lavorazioni_tenant_id` (`tenant_id`, `id`),
  KEY `idx_lavorazioni_data` (`tenant_id`, `data_lavorazione`),
  KEY `idx_lavorazioni_operatore` (`tenant_id`, `operatore_id`),
  KEY `idx_lavorazioni_ricetta` (`tenant_id`, `ricetta_id`),
  CONSTRAINT `fk_lavorazioni_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_lavorazioni_operatore` FOREIGN KEY (`tenant_id`, `operatore_id`)
    REFERENCES `dipendenti` (`tenant_id`, `ID`) ON DELETE RESTRICT,
  CONSTRAINT `fk_lavorazioni_ricetta` FOREIGN KEY (`tenant_id`, `ricetta_id`)
    REFERENCES `ricette` (`tenant_id`, `id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `lotti` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `articolo_id` bigint NOT NULL,
  `tipo_lotto` char(1) NOT NULL,
  `progressivo` int NOT NULL,
  `codice_lotto` varchar(32) NOT NULL,
  `data_creazione` date NOT NULL,
  `data_scadenza` date DEFAULT NULL,
  `data_tmc` date DEFAULT NULL,
  `lotto_fornitore` varchar(64) DEFAULT NULL,
  `origine` varchar(255) DEFAULT NULL,
  `categoria_bovina` char(1) DEFAULT NULL,
  `denominazione_vendita` varchar(32) DEFAULT NULL,
  `indicazione_eta` varchar(80) DEFAULT NULL,
  `codice_riferimento` varchar(255) DEFAULT NULL,
  `bollo_macello` varchar(32) DEFAULT NULL,
  `paese_nascita` varchar(80) DEFAULT NULL,
  `paese_ingrasso` varchar(255) DEFAULT NULL,
  `paese_macellazione` varchar(80) DEFAULT NULL,
  `data_macellazione` date DEFAULT NULL,
  `paese_sezionamento` varchar(80) DEFAULT NULL,
  `bollo_sezionamento` varchar(32) DEFAULT NULL,
  `temperatura_ingresso` decimal(6,2) DEFAULT NULL,
  `note_lotto` varchar(500) DEFAULT NULL,
  `quantita_iniziale` decimal(12,3) NOT NULL,
  `quantita_disponibile` decimal(12,3) NOT NULL,
  `unita_misura` varchar(8) NOT NULL,
  `documento_ingresso_id` bigint DEFAULT NULL,
  `lavorazione_id` bigint DEFAULT NULL,
  `attivo` tinyint(1) NOT NULL DEFAULT 1,
  `creato_il` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_lotti_tenant_id` (`tenant_id`, `id`),
  UNIQUE KEY `uq_lotti_tenant_codice` (`tenant_id`, `codice_lotto`),
  UNIQUE KEY `uq_lotti_tenant_tipo_progressivo` (`tenant_id`, `tipo_lotto`, `progressivo`),
  KEY `idx_lotti_tenant_articolo` (`tenant_id`, `articolo_id`),
  KEY `idx_lotti_tenant_disponibilita` (`tenant_id`, `quantita_disponibile`),
  KEY `idx_lotti_tenant_data` (`tenant_id`, `data_creazione`),
  CONSTRAINT `chk_lotti_tipo` CHECK (`tipo_lotto` IN ('A', 'V')),
  CONSTRAINT `chk_lotti_quantita` CHECK (
    `quantita_iniziale` > 0 AND `quantita_disponibile` >= 0
  ),
  CONSTRAINT `chk_lotti_data_scadenza_tmc`
    CHECK (`data_scadenza` IS NULL OR `data_tmc` IS NULL),
  CONSTRAINT `chk_lotti_categoria_bovina` CHECK (
    `categoria_bovina` IS NULL
    OR `categoria_bovina` IN ('V', 'Z', 'A', 'B', 'C', 'D', 'E')
  ),
  CONSTRAINT `chk_lotti_denominazione_bovina` CHECK (
    (
      `categoria_bovina` IS NULL
      AND `denominazione_vendita` IS NULL
      AND `indicazione_eta` IS NULL
    )
    OR (
      `categoria_bovina` = 'V'
      AND `denominazione_vendita` = 'Vitello'
      AND `indicazione_eta` = 'Età alla macellazione: fino a 8 mesi'
    )
    OR (
      `categoria_bovina` = 'Z'
      AND `denominazione_vendita` = 'Vitellone'
      AND `indicazione_eta` = 'Età alla macellazione: da 8 a 12 mesi'
    )
    OR (
      `categoria_bovina` IN ('A', 'B', 'C', 'D', 'E')
      AND `denominazione_vendita` = 'Bovino adulto'
      AND `indicazione_eta` IS NULL
    )
  ),
  CONSTRAINT `chk_lotti_identita_bovina` CHECK (
    (
      `categoria_bovina` IS NULL
      AND `codice_riferimento` IS NULL
      AND `bollo_macello` IS NULL
      AND `paese_nascita` IS NULL
      AND `paese_ingrasso` IS NULL
      AND `paese_macellazione` IS NULL
      AND `data_macellazione` IS NULL
    )
    OR (
      `categoria_bovina` IS NOT NULL
      AND `codice_riferimento` IS NOT NULL
      AND `bollo_macello` IS NOT NULL
      AND `paese_nascita` IS NOT NULL
      AND `paese_ingrasso` IS NOT NULL
      AND `paese_macellazione` IS NOT NULL
      AND `data_macellazione` IS NOT NULL
    )
    OR (
      `categoria_bovina` IS NOT NULL
      AND `codice_riferimento` IS NULL
      AND `bollo_macello` IS NOT NULL
      AND `paese_nascita` IS NULL
      AND `paese_ingrasso` IS NULL
      AND `paese_macellazione` IS NOT NULL
      AND `data_macellazione` IS NOT NULL
      AND `origine` LIKE 'Origine: non UE%'
    )
  ),
  CONSTRAINT `chk_lotti_sezionamento` CHECK (
    (`paese_sezionamento` IS NULL AND `bollo_sezionamento` IS NULL)
    OR (`paese_sezionamento` IS NOT NULL AND `bollo_sezionamento` IS NOT NULL)
  ),
  CONSTRAINT `fk_lotti_articolo` FOREIGN KEY (`tenant_id`, `articolo_id`)
    REFERENCES `articoli` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_lotti_documento_ingresso` FOREIGN KEY (`tenant_id`, `documento_ingresso_id`)
    REFERENCES `documenti_ingresso` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_lotti_lavorazione` FOREIGN KEY (`tenant_id`, `lavorazione_id`)
    REFERENCES `lavorazioni` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_lotti_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `movimenti_lotto` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `lotto_id` bigint NOT NULL,
  `tipo` varchar(16) NOT NULL,
  `quantita_delta` decimal(12,3) NOT NULL,
  `motivo` varchar(16) DEFAULT NULL,
  `documento_ingresso_id` bigint DEFAULT NULL,
  `lavorazione_id` bigint DEFAULT NULL,
  `creato_il` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_movimenti_lotto_lotto` (`tenant_id`, `lotto_id`, `id`),
  CONSTRAINT `chk_movimenti_lotto_tipo` CHECK (
    `tipo` IN ('INGRESSO', 'CONSUMO', 'PRODUZIONE', 'RETTIFICA', 'VENDITA')
  ),
  CONSTRAINT `chk_movimenti_lotto_delta` CHECK (`quantita_delta` <> 0),
  CONSTRAINT `fk_movimenti_lotto_lotto` FOREIGN KEY (`tenant_id`, `lotto_id`)
    REFERENCES `lotti` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_movimenti_lotto_documento` FOREIGN KEY (`tenant_id`, `documento_ingresso_id`)
    REFERENCES `documenti_ingresso` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_movimenti_lotto_lavorazione` FOREIGN KEY (`tenant_id`, `lavorazione_id`)
    REFERENCES `lavorazioni` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_movimenti_lotto_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `vendite` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `numero` bigint unsigned NOT NULL,
  `data_vendita` datetime NOT NULL,
  `cliente_id` bigint DEFAULT NULL,
  `tipo_documento` varchar(16) NOT NULL,
  `creato_il` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_vendite_tenant_id` (`tenant_id`, `id`),
  UNIQUE KEY `uq_vendite_tenant_numero` (`tenant_id`, `numero`),
  KEY `idx_vendite_tenant_data` (`tenant_id`, `data_vendita`),
  KEY `idx_vendite_tenant_cliente` (`tenant_id`, `cliente_id`),
  CONSTRAINT `chk_vendite_tipo_documento`
    CHECK (`tipo_documento` IN ('DDT', 'RICEVUTA')),
  CONSTRAINT `fk_vendite_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_vendite_cliente` FOREIGN KEY (`tenant_id`, `cliente_id`)
    REFERENCES `soggetti` (`tenant_id`, `id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `righe_vendita` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `vendita_id` bigint NOT NULL,
  `lotto_id` bigint NOT NULL,
  `articolo_id` bigint NOT NULL,
  `quantita` decimal(12,3) NOT NULL,
  `unita_misura` varchar(8) NOT NULL,
  `prezzo_unitario` decimal(12,4) NOT NULL,
  `iva_percentuale` decimal(5,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (`id`),
  KEY `idx_righe_vendita_documento` (`tenant_id`, `vendita_id`, `id`),
  KEY `idx_righe_vendita_lotto` (`tenant_id`, `lotto_id`),
  CONSTRAINT `chk_righe_vendita_quantita_prezzo_iva`
    CHECK (
      `quantita` > 0 AND `prezzo_unitario` >= 0
      AND `iva_percentuale` >= 0 AND `iva_percentuale` <= 100
    ),
  CONSTRAINT `fk_righe_vendita_documento` FOREIGN KEY (`tenant_id`, `vendita_id`)
    REFERENCES `vendite` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_righe_vendita_lotto` FOREIGN KEY (`tenant_id`, `lotto_id`)
    REFERENCES `lotti` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_righe_vendita_articolo` FOREIGN KEY (`tenant_id`, `articolo_id`)
    REFERENCES `articoli` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_righe_vendita_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `lavorazione_scarto` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `lavorazione_id` bigint NOT NULL,
  `descrizione` varchar(120) NOT NULL,
  `quantita` decimal(12,3) NOT NULL,
  `unita_misura` varchar(8) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_lavorazione_scarto` (`tenant_id`, `lavorazione_id`),
  CONSTRAINT `chk_lavorazione_scarto_quantita` CHECK (`quantita` > 0),
  CONSTRAINT `fk_lavorazione_scarto_lavorazione` FOREIGN KEY (`tenant_id`, `lavorazione_id`)
    REFERENCES `lavorazioni` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_lavorazione_scarto_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `righe_ingresso_tracciato` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `documento_ingresso_id` bigint NOT NULL,
  `lotto_id` bigint NOT NULL,
  `quantita` decimal(12,3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_righe_ingresso_tenant_id` (`tenant_id`, `id`),
  UNIQUE KEY `uq_righe_ingresso_lotto` (`tenant_id`, `lotto_id`),
  CONSTRAINT `chk_righe_ingresso_quantita` CHECK (`quantita` > 0),
  CONSTRAINT `fk_righe_ingresso_documento` FOREIGN KEY (`tenant_id`, `documento_ingresso_id`)
    REFERENCES `documenti_ingresso` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_righe_ingresso_lotto` FOREIGN KEY (`tenant_id`, `lotto_id`)
    REFERENCES `lotti` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_righe_ingresso_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `lavorazione_input` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `lavorazione_id` bigint NOT NULL,
  `lotto_id` bigint NOT NULL,
  `quantita` decimal(12,3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_lavorazione_input_lotto` (`tenant_id`, `lotto_id`),
  CONSTRAINT `chk_lavorazione_input_quantita` CHECK (`quantita` > 0),
  CONSTRAINT `fk_lavorazione_input_lavorazione` FOREIGN KEY (`tenant_id`, `lavorazione_id`)
    REFERENCES `lavorazioni` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_lavorazione_input_lotto` FOREIGN KEY (`tenant_id`, `lotto_id`)
    REFERENCES `lotti` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_lavorazione_input_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `lavorazione_output` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `tenant_id` bigint NOT NULL,
  `lavorazione_id` bigint NOT NULL,
  `articolo_id` bigint NOT NULL,
  `lotto_id` bigint NOT NULL,
  `quantita` decimal(12,3) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_lavorazione_output_lotto` (`tenant_id`, `lotto_id`),
  CONSTRAINT `chk_lavorazione_output_quantita` CHECK (`quantita` > 0),
  CONSTRAINT `fk_lavorazione_output_lavorazione` FOREIGN KEY (`tenant_id`, `lavorazione_id`)
    REFERENCES `lavorazioni` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_lavorazione_output_articolo` FOREIGN KEY (`tenant_id`, `articolo_id`)
    REFERENCES `articoli` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_lavorazione_output_lotto` FOREIGN KEY (`tenant_id`, `lotto_id`)
    REFERENCES `lotti` (`tenant_id`, `id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_lavorazione_output_tenant` FOREIGN KEY (`tenant_id`)
    REFERENCES `tenant` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- ---------------------------------------------------------------------------
-- RESTORE FOREIGN KEY CHECKS
-- ---------------------------------------------------------------------------
SET FOREIGN_KEY_CHECKS=1;
