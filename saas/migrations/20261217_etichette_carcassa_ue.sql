-- Etichette A–E secondo l'allegato IV del reg. (UE) n. 1308/2013.
-- Aggiorna solo il seme «Bovino adulto»: un'etichetta già personalizzata resta.

UPDATE `categorie_carcassa`
SET `etichetta` = 'Maschio non castrato (12-24 mesi)'
WHERE `codice` = 'A' AND `etichetta` = 'Bovino adulto';

UPDATE `categorie_carcassa`
SET `etichetta` = 'Maschio non castrato (da 24 mesi)'
WHERE `codice` = 'B' AND `etichetta` = 'Bovino adulto';

UPDATE `categorie_carcassa`
SET `etichetta` = 'Maschio castrato (da 12 mesi)'
WHERE `codice` = 'C' AND `etichetta` = 'Bovino adulto';

UPDATE `categorie_carcassa`
SET `etichetta` = 'Femmina che ha già figliato'
WHERE `codice` = 'D' AND `etichetta` = 'Bovino adulto';

UPDATE `categorie_carcassa`
SET `etichetta` = 'Altra femmina (da 12 mesi)'
WHERE `codice` = 'E' AND `etichetta` = 'Bovino adulto';
