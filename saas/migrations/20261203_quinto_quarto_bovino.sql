-- Aggiunge il quinto quarto bovino a tutti i tenant già esistenti.
-- Crea la categoria Bovino quando manca e non reinserisce codici già presenti.

INSERT INTO `categorie` (`tenant_id`, `nome`)
SELECT `t`.`id`, 'Bovino'
FROM `tenant` AS `t`
WHERE NOT EXISTS (
  SELECT 1
  FROM `categorie` AS `gia`
  WHERE `gia`.`tenant_id` = `t`.`id`
    AND `gia`.`nome` = 'Bovino'
);

INSERT INTO `articoli` (
  `tenant_id`, `codice`, `nome`, `categoria_id`,
  `unita_misura`, `utilizzabile_come_input`
)
SELECT `cat`.`tenant_id`, `voce`.`codice`, `voce`.`nome`, `cat`.`id`, 'kg', 1
FROM `categorie` AS `cat`
CROSS JOIN (
  SELECT 'BOV-FEGATO' AS `codice`, 'Fegato bovino' AS `nome`
  UNION ALL SELECT 'BOV-LINGUA', 'Lingua bovina'
  UNION ALL SELECT 'BOV-GUANCIA', 'Guancia bovina'
  UNION ALL SELECT 'BOV-CUORE', 'Cuore bovino'
  UNION ALL SELECT 'BOV-ROGNONE', 'Rognone bovino'
  UNION ALL SELECT 'BOV-TRIPPA', 'Trippa bovina'
  UNION ALL SELECT 'BOV-ANIMELLE', 'Animelle bovine'
) AS `voce`
WHERE `cat`.`nome` = 'Bovino'
  AND NOT EXISTS (
    SELECT 1
    FROM `articoli` AS `gia`
    WHERE `gia`.`tenant_id` = `cat`.`tenant_id`
      AND `gia`.`codice` = `voce`.`codice`
  );
