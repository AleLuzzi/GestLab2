-- Anagrafica delle categorie di carcassa ufficiali, una per tenant.
-- I lotti continuano a salvare la lettera come testo: non c'è foreign key.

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
