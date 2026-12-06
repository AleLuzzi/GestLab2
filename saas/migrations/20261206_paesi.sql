-- Anagrafica paesi di origine, allevamento e macellazione, una per tenant.
-- I lotti continuano a salvare il nome come testo: non c'è foreign key.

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

INSERT INTO `paesi` (`tenant_id`, `nome`, `codice`)
SELECT `t`.`id`, `semi`.`nome`, `semi`.`codice`
FROM `tenant` AS `t`
CROSS JOIN (
  SELECT 'Italia' AS `nome`, 'IT' AS `codice`
  UNION ALL SELECT 'Germania', 'DE'
  UNION ALL SELECT 'Francia', 'FR'
) AS `semi`
WHERE NOT EXISTS (
  SELECT 1
  FROM `paesi` AS `p`
  WHERE `p`.`tenant_id` = `t`.`id`
    AND `p`.`codice` = `semi`.`codice`
);
