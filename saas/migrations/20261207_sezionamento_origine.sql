-- Laboratorio di sezionamento (Reg. CE 1760/2000, art. 13) e deroga
-- per la carne bovina importata senza i dati completi (art. 15).

ALTER TABLE `lotti`
  ADD COLUMN `paese_sezionamento` varchar(80) NULL AFTER `data_macellazione`,
  ADD COLUMN `bollo_sezionamento` varchar(32) NULL AFTER `paese_sezionamento`;

ALTER TABLE `lotti` DROP CONSTRAINT `chk_lotti_identita_bovina`;

ALTER TABLE `lotti`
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
  ADD CONSTRAINT `chk_lotti_sezionamento` CHECK (
    (`paese_sezionamento` IS NULL AND `bollo_sezionamento` IS NULL)
    OR (`paese_sezionamento` IS NOT NULL AND `bollo_sezionamento` IS NOT NULL)
  );
