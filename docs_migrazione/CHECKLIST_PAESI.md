# Checklist paesi di origine, allevamento e macellazione

Checklist per l’anagrafica paesi usata in ingresso merce al posto della digitazione di origine, allevamento e macellazione. Le decisioni sotto sono chiuse.

## Come usarla

- Seguire le fasi nell’ordine: schema, template macelleria, API, modale di ingresso, card in Configurazioni, verifica.
- Spuntare una voce solo dopo aver verificato il criterio indicato sulla voce stessa.

## Decisioni chiuse

- Tabella nuova `paesi`, una riga per tenant. Non si aggiungono foreign key su `lotti`: `origine`, `paese_nascita`, `paese_ingrasso` e `paese_macellazione` restano stringhe. Un paese rinominato o eliminato non riscrive i lotti già registrati.
- Semi fissi, in quest’ordine: Italia con codice `IT`, Germania con `DE`, Francia con `FR`. Nel tenant sono univoci sia il nome sia il codice. Il codice è `char(2)`, maiuscolo, lettere A-Z. Il confronto del nome resta sulla collation esistente (`utf8mb4_general_ci`).
- Il catalogo `macelleria` li inserisce nella stessa transazione di `esegui_onboarding`, solo se la sequenza articoli non è vuota. Il catalogo `vuoto` non inserisce paesi.
- La migration semina gli stessi tre paesi su ogni tenant già presente. Un tenant nuovo `vuoto` parte senza paesi e li aggiunge dalla card.
- In ingresso merce origine non bovina, paese di nascita, paesi di allevamento e paese di macellazione sono pulsanti della modale di scelta. L’etichetta mostra nome e codice (`Italia · IT`). Sul lotto si salva il nome. Allevamento è una scelta multipla salvata come nomi separati da virgola. Un pulsante copia lo stesso paese su nascita, allevamento e macellazione.
- Configurazioni ha la card Paesi. Creazione e modifica passano da una finestra modale con tastiera virtuale maiuscola.

## 1. Schema

- [x] In `saas/init_database.sql`, dopo `categorie`, creare `paesi`: `id` bigint autoincrement, `tenant_id` bigint not null, `nome` varchar(80) not null, `codice` char(2) not null. Primary key `id`. Unique `(tenant_id, id)`, unique `(tenant_id, nome)` e unique `(tenant_id, codice)`. Foreign key `tenant_id` verso `tenant(id)` con `ON DELETE CASCADE`. Check del codice su due lettere maiuscole. Motore InnoDB, charset utf8mb4.
- [x] Aggiungere `saas/migrations/20261206_paesi.sql`: `CREATE TABLE IF NOT EXISTS paesi` con gli stessi vincoli, poi `INSERT` di Italia/`IT`, Germania/`DE` e Francia/`FR` per ogni riga di `tenant` solo se quel codice non esiste già nello stesso tenant.
- [x] Non modificare le colonne di `lotti` né i check `chk_lotti_identita_bovina`.

## 2. Template macelleria

- [x] In `saas/services/onboarding.py` definire `PAESI_MACELLERIA = (("Italia", "IT"), ("Germania", "DE"), ("Francia", "FR"))`.
- [x] In `esegui_onboarding`, nello stesso `if articoli:` e nella stessa transazione, inserire i tre paesi per il `tenant_id` appena creato. Il catalogo vuoto non esegue quell’insert.
- [x] `tests/test_onboarding.py`: il catalogo macelleria vede tre `INSERT INTO paesi` con Italia/`IT`, Germania/`DE` e Francia/`FR`; il catalogo vuoto non contiene `INSERT INTO paesi`.
- [x] Nel collaudo che crea un laboratorio macelleria (`tests/test_catalogo_disegno.py`) leggere dal database che il tenant ha Francia/`FR`, Germania/`DE` e Italia/`IT`. Il test resta saltato senza `GESTLAB_COLLAUDO_LIVE`.

## 3. API

- [x] Schemi `PaeseCreate`, `PaeseUpdate` e `PaeseOut` in `saas/schemas.py`. Il codice è normalizzato in due lettere maiuscole.
- [x] Repository `saas/repositories/paesi_repo.py`: lista ordinata per nome, crea, aggiorna, elimina. Nome o codice duplicato: 409 con testo leggibile. Id di un altro tenant: 404. L’eliminazione non controlla i lotti.
- [x] Endpoint `GET/POST /api/v1/paesi`, `PUT/DELETE /api/v1/paesi/{paese_id}`. Lettura per l’utente autenticato, creazione e rinomina per admin e operatore, eliminazione solo admin. Coperto da `tests/test_paesi.py`.

## 4. Modale in ingresso merce

- [x] In `web/index.html` i quattro campi sono pulsanti `scelta-lancio` con input nascosti. Allevamento resta una stringa di nomi separati da virgola. C’è il pulsante «Stesso paese per nascita, allevamento e macellazione».
- [x] All’apertura di ingresso merce si carica `GET /api/v1/paesi`. Lista vuota o errore: il pulsante lo dice e resta disabilitato.
- [x] Nascita, macellazione e origine non bovina sono scelta singola. L’etichetta in griglia è `Italia · IT` e l’id salvato è il nome. Allevamento è scelta multipla con conferma.
- [x] La scorciatoia scrive lo stesso nome nei tre campi bovini e aggiorna l’anteprima.
- [x] Azzerare il movimento svuota anche le etichette dei pulsanti. L’origine non bovina resta nascosta per vitello e bovino adulto.

## 5. Card CRUD in Configurazioni

- [x] Card «Paesi» in Configurazioni e pannello `#view-paesi` con griglia, indietro/avanti, Nuovo, Modifica, Elimina.
- [x] Nuovo e Modifica aprono un dialog con tastiera virtuale per il nome e due lettere per il codice. Le scorciatoie Italia/`IT`, Germania/`DE` e Francia/`FR` compaiono se quel codice non è già in elenco. Il 409 di nome o codice duplicato resta nel dialog.
- [x] La vista è registrata in `web/js/core/navigation.js` e il modulo è `web/js/features/paesi.js`.

## 6. Verifica

- [x] `python -m unittest tests.test_onboarding tests.test_paesi` passa.
- [ ] In browser, con una sessione aperta e la migration applicata: scegliere Italia per i tre campi bovini, aggiungere la riga e leggere i paesi nel riepilogo; da Configurazioni creare un paese, rivederlo nella modale, rinominarlo ed eliminarlo. Senza sessione la pagina mostra la card, la tastiera, le scorciatoie e la modale di scelta (Italia resta il nome salvato); il salvataggio risponde 401.
