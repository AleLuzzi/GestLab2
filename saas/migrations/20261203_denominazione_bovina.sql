-- Identità bovina sul lotto: categoria di carcassa, denominazione di vendita
-- e dati di tracciabilità del Reg. (CE) 1760/2000. I lotti già presenti restano nulli.

ALTER TABLE `lotti`
  ADD COLUMN `categoria_bovina` char(1) NULL AFTER `origine`,
  ADD COLUMN `denominazione_vendita` varchar(32) NULL AFTER `categoria_bovina`,
  ADD COLUMN `indicazione_eta` varchar(80) NULL AFTER `denominazione_vendita`,
  ADD COLUMN `codice_riferimento` varchar(255) NULL AFTER `indicazione_eta`,
  ADD COLUMN `bollo_macello` varchar(32) NULL AFTER `codice_riferimento`,
  ADD COLUMN `paese_nascita` varchar(80) NULL AFTER `bollo_macello`,
  ADD COLUMN `paese_ingrasso` varchar(255) NULL AFTER `paese_nascita`,
  ADD COLUMN `paese_macellazione` varchar(80) NULL AFTER `paese_ingrasso`,
  ADD COLUMN `data_macellazione` date NULL AFTER `paese_macellazione`,
  ADD CONSTRAINT `chk_lotti_categoria_bovina` CHECK (
    `categoria_bovina` IS NULL
    OR `categoria_bovina` IN ('V', 'Z', 'A', 'B', 'C', 'D', 'E')
  ),
  ADD CONSTRAINT `chk_lotti_denominazione_bovina` CHECK (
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
  ADD CONSTRAINT `chk_lotti_identita_bovina` CHECK (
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
  );
