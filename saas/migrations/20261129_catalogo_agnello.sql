-- Catalogo macelleria: categoria Agnello e i nove tagli di anagrafica.
-- Solo i tenant che hanno già Bovino, Vitello, Suino, Condimento e Preparato.
-- Un codice già presente nello stesso tenant non viene reinserito.

INSERT INTO `categorie` (`tenant_id`, `nome`)
SELECT `base`.`tenant_id`, 'Agnello'
FROM (
  SELECT `tenant_id`
  FROM `categorie`
  WHERE `nome` IN ('Bovino', 'Vitello', 'Suino', 'Condimento', 'Preparato')
  GROUP BY `tenant_id`
  HAVING COUNT(DISTINCT `nome`) = 5
) AS `base`
WHERE NOT EXISTS (
  SELECT 1
  FROM `categorie` AS `gia`
  WHERE `gia`.`tenant_id` = `base`.`tenant_id`
    AND `gia`.`nome` = 'Agnello'
);

INSERT INTO `articoli` (
  `tenant_id`, `codice`, `nome`, `categoria_id`,
  `unita_misura`, `utilizzabile_come_input`
)
SELECT `cat`.`tenant_id`, `voce`.`codice`, `voce`.`nome`, `cat`.`id`, 'kg', 1
FROM `categorie` AS `cat`
INNER JOIN (
  SELECT `tenant_id`
  FROM `categorie`
  WHERE `nome` IN ('Bovino', 'Vitello', 'Suino', 'Condimento', 'Preparato')
  GROUP BY `tenant_id`
  HAVING COUNT(DISTINCT `nome`) = 5
) AS `macelleria`
  ON `macelleria`.`tenant_id` = `cat`.`tenant_id`
INNER JOIN (
  SELECT 'AGN-INTERO' AS `codice`, 'Agnello intero' AS `nome`
  UNION ALL SELECT 'AGN-MEZZENA', 'Mezzena di agnello'
  UNION ALL SELECT 'AGN-COLLO', 'Collo di agnello'
  UNION ALL SELECT 'AGN-SPALLA', 'Spalla di agnello'
  UNION ALL SELECT 'AGN-PETTO', 'Petto di agnello'
  UNION ALL SELECT 'AGN-CARRE', 'Carrè di agnello'
  UNION ALL SELECT 'AGN-SELLA', 'Sella di agnello'
  UNION ALL SELECT 'AGN-COSCIOTTO', 'Cosciotto di agnello'
  UNION ALL SELECT 'AGN-STINCO', 'Stinco di agnello'
) AS `voce`
WHERE `cat`.`nome` = 'Agnello'
  AND NOT EXISTS (
    SELECT 1
    FROM `articoli` AS `gia`
    WHERE `gia`.`tenant_id` = `cat`.`tenant_id`
      AND `gia`.`codice` = `voce`.`codice`
  );
