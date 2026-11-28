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

INSERT INTO `categorie` (`tenant_id`, `nome`)
SELECT `tenant_id`,
       CASE `chiave`
         WHEN 'bovino' THEN 'Bovino'
         WHEN 'vitello' THEN 'Vitello'
         WHEN 'suino' THEN 'Suino'
         WHEN 'condimento' THEN 'Condimento'
         WHEN 'preparato' THEN 'Preparato'
         ELSE `nome_rappresentante`
       END
FROM (
  SELECT `tenant_id`,
         CASE
           WHEN LOWER(REPLACE(TRIM(`categoria`), ' ', '')) IN
             ('bovino', 'vitello', 'suino', 'condimento', 'preparato')
           THEN LOWER(REPLACE(TRIM(`categoria`), ' ', ''))
           ELSE LOWER(TRIM(`categoria`))
         END AS `chiave`,
         MIN(TRIM(`categoria`)) AS `nome_rappresentante`
  FROM `articoli`
  WHERE `categoria` IS NOT NULL
    AND CHAR_LENGTH(TRIM(`categoria`)) > 0
  GROUP BY `tenant_id`,
           CASE
             WHEN LOWER(REPLACE(TRIM(`categoria`), ' ', '')) IN
               ('bovino', 'vitello', 'suino', 'condimento', 'preparato')
             THEN LOWER(REPLACE(TRIM(`categoria`), ' ', ''))
             ELSE LOWER(TRIM(`categoria`))
           END
) AS `nomi_distinti`;

ALTER TABLE `articoli`
  ADD COLUMN `categoria_id` bigint DEFAULT NULL,
  ADD KEY `idx_articoli_categoria` (`tenant_id`, `categoria_id`);

UPDATE `articoli` AS `a`
INNER JOIN `categorie` AS `c`
  ON `c`.`tenant_id` = `a`.`tenant_id`
 AND `c`.`nome` = CASE
      WHEN LOWER(REPLACE(TRIM(`a`.`categoria`), ' ', '')) = 'bovino' THEN 'Bovino'
      WHEN LOWER(REPLACE(TRIM(`a`.`categoria`), ' ', '')) = 'vitello' THEN 'Vitello'
      WHEN LOWER(REPLACE(TRIM(`a`.`categoria`), ' ', '')) = 'suino' THEN 'Suino'
      WHEN LOWER(REPLACE(TRIM(`a`.`categoria`), ' ', '')) = 'condimento' THEN 'Condimento'
      WHEN LOWER(REPLACE(TRIM(`a`.`categoria`), ' ', '')) = 'preparato' THEN 'Preparato'
      ELSE TRIM(`a`.`categoria`)
    END
SET `a`.`categoria_id` = `c`.`id`
WHERE `a`.`categoria` IS NOT NULL
  AND CHAR_LENGTH(TRIM(`a`.`categoria`)) > 0;

ALTER TABLE `articoli`
  ADD CONSTRAINT `fk_articoli_categoria`
  FOREIGN KEY (`tenant_id`, `categoria_id`)
  REFERENCES `categorie` (`tenant_id`, `id`)
  ON DELETE RESTRICT;

ALTER TABLE `articoli` DROP COLUMN `categoria`;

DROP TABLE IF EXISTS `merceologie`;
