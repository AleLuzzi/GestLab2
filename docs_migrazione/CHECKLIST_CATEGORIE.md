# Checklist categorie articoli

Checklist per sostituire la tabella e la schermata Merceologie con un’anagrafica categorie collegata agli articoli. Le decisioni sotto sono chiuse: non vanno riaperte durante la realizzazione.

## Come usarla

- Seguire le fasi nell’ordine: schema e dati esistenti, onboarding del catalogo macelleria, API, interfaccia, rimozione del residuo Kivy, verifica.
- Spuntare una voce solo dopo aver verificato il criterio indicato sulla voce stessa.
- Il documento descrive il lavoro. Non sostituisce `init_database.sql`, le API né la pagina di configurazione finché le voci non sono spuntate.

## Decisioni chiuse

- Si crea la tabella `categorie`, una per tenant. Non si riusa `merceologie` e non si copiano le sue righe: sono un residuo del desktop Kivy (reparto e flag inventario, taglio, ingrediente base), non le categorie degli articoli.
- `articoli.categoria` (`varchar(80)` in `saas/init_database.sql`) diventa `categoria_id`. La foreign key è composta `(tenant_id, categoria_id)` verso `categorie (tenant_id, id)`, con `ON DELETE RESTRICT`. Un articolo senza categoria ha `categoria_id` nullo.
- I tenant già presenti ricevono una riga di `categorie` per ogni valore distinto e non vuoto di `articoli.categoria` (dopo il trim, nello stesso tenant). Poi la foreign key punta a quella riga. Una stringa vuota o di soli spazi non crea una categoria e lascia `categoria_id` nullo.
- Un tenant nuovo con catalogo `macelleria` nasce con cinque categorie, nell’ordine dei pulsanti di ingresso merce: Bovino, Vitello, Suino, Condimento, Preparato. Gli articoli di `TEMPLATE_MACELLERIA` in `saas/services/onboarding.py` si inseriscono con `categoria_id`. Esempio: `SUI-MEZZENA` / «Mezzena di suino» punta a Suino, `BOV-MEZZENA` / «Mezzena bovina» a Bovino, `VIT-MEZZENA` / «Mezzena di vitello» a Vitello, `COND-SALE` / «Sale» a Condimento, `PREP-SALSICCIA` / «Salsicce fresche» a Preparato. Nessun articolo del template resta senza categoria. Il catalogo `vuoto` non crea articoli e non crea queste categorie.
- Create e update articolo accettano `categoria_id`. Le risposte continuano a esporre `categoria` come nome letto in join, così ingresso merce, tracciabilità e vendite filtrano ancora sulla stringa. I profili disegno restano agganciati ai nomi `Bovino`, `Vitello` e `Suino` in `web/js/features/ingresso-articoli-disegno.js`.
- `articoli_bilancia.merceologia` non si tocca: è un campo del tracciato bilancia, non l’anagrafica. Il campo `merceologia` nelle righe di stampa DDT (`tests/test_saas_e2e.py`, `genera_ddt_pdf`) è un’etichetta del PDF, non la tabella da eliminare.
- La schermata Configurazioni sostituisce Merceologie con Categorie: solo il nome, senza reparto e senza flag.

## 1. Schema e dati già presenti

Tabella nuova accanto ad `articoli` in `saas/init_database.sql`. Stesso motore e charset delle altre anagrafiche (`InnoDB`, `utf8mb4`). La chiave unica `(tenant_id, id)` serve alla foreign key composta, come su `articoli`.

- [x] Creare `categorie` con `id` bigint autoincrement, `tenant_id` bigint not null, `nome` varchar(80) not null. Chiave primaria `id`. Unique `(tenant_id, id)` e unique `(tenant_id, nome)`. Foreign key `tenant_id` verso `tenant(id)` con `ON DELETE CASCADE`. Indice di supporto sulla coppia tenant e nome.
- [x] Su `articoli`, aggiungere `categoria_id` bigint null, indice `(tenant_id, categoria_id)` e vincolo `fk_articoli_categoria` su `(tenant_id, categoria_id)` verso `categorie (tenant_id, id)` con `ON DELETE RESTRICT`. Togliere la colonna `categoria`.
- [x] Togliere da `init_database.sql` l’intero `CREATE TABLE merceologie` e i vincoli `fk_merceologie_tenant` e `fk_merceologie_reparto`. Non toccare `articoli_bilancia.merceologia`.
- [x] Aggiungere una migration in `saas/migrations/` (data del giorno, nome che cita categorie). Ordine: creare `categorie`; inserire i nomi distinti; aggiungere `categoria_id` ancora senza vincolo; aggiornare gli articoli; aggiungere la foreign key; eliminare `articoli.categoria`; eliminare `merceologie`.
- [x] Nel backfill, per ogni tenant, inserire `TRIM(categoria)` solo se dopo il trim resta almeno un carattere. Raggruppare in modo coerente con la collation della unique `(tenant_id, nome)`, così `Suino` e `suino` diventano una sola riga. Se il valore, ignorando maiuscole e spazi, coincide con Bovino, Vitello, Suino, Condimento o Preparato, salvare quel nome canonico.
- [x] Collegare ogni articolo alla riga il cui nome coincide con il trim della vecchia categoria dello stesso tenant. Articoli con categoria nulla o vuota restano con `categoria_id` nullo.
- [x] Prima del `DROP TABLE merceologie`, controllare in `information_schema` le foreign key che la referenziano. Lo schema SaaS in `init_database.sql` non ha la tabella `tagli`. Se un database vivo ha ancora `tagli.id_merceologia` dal desktop, togliere quel vincolo. Non migrare `tagli` dentro `categorie`.
- [x] Applicare la migration su un database che ha già articoli con categoria testuale e verificare: stessa quantità di articoli, ogni vecchio nome non vuoto ha una categoria, `SUI-MEZZENA` (se presente) punta al nome Suino, un articolo senza categoria resta nullo, `DROP` di una categoria usata fallisce.

## 2. Onboarding del catalogo macelleria

Il catalogo è la tupla `TEMPLATE_MACELLERIA` in `saas/services/onboarding.py`: codice, nome, nome categoria, unità, flag input. L’inserimento è nel ciclo di `esegui_onboarding` in `saas/repositories/tenant_repo.py`, oggi `INSERT INTO articoli (..., categoria, ...)`.

- [x] Definire in un solo punto l’elenco ordinato Bovino, Vitello, Suino, Condimento, Preparato, lo stesso ordine di `ORDINE_CATEGORIE_INGRESSO` in `web/js/features/ingresso-merce.js`.
- [x] In `esegui_onboarding`, nella stessa transazione del tenant, se la sequenza articoli non è vuota: inserire le cinque categorie per quel `tenant_id`, poi risolvere il terzo campo di ogni tupla sull’`id` della categoria con lo stesso nome, poi inserire l’articolo con `categoria_id`. Se il nome del template non è tra le cinque, far fallire la transazione con rollback: il template non deve inventare una sesta categoria in silenzio.
- [x] Il catalogo `vuoto` (`crea_laboratorio` passa `articoli = ()`) non esegue insert né su `categorie` né su `articoli`.
- [x] Aggiornare `tests/test_onboarding.py`: `test_butcher_template_inserts_articles_without_lots` oggi confronta i parametri dell’`INSERT` articoli con la stringa categoria. Dopo il cambio deve vedere cinque `INSERT INTO categorie` nell’ordine Bovino, Vitello, Suino, Condimento, Preparato, e gli articoli con l’id risolto. `SUI-MEZZENA` risulta collegato a Suino, `BOV-MEZZENA` a Bovino, `VIT-MEZZENA` a Vitello, `COND-SALE` a Condimento, `PREP-SALSICCIA` a Preparato. Il test del catalogo vuoto continua a non contenere `INSERT INTO articoli` e non deve contenere `INSERT INTO categorie`.
- [x] Nel collaudo che crea un laboratorio con `catalogo="macelleria"` (`tests/test_catalogo_disegno.py`, `_crea_tenant_macelleria_collaudo`), leggere dal database che quei cinque codici hanno la categoria attesa e che il numero di categorie del tenant è cinque.
- [x] Aggiornare `docs_migrazione/CREAZIONE_NUOVO_TENANT.md`: il catalogo macelleria crea le cinque categorie e gli articoli già collegati; il catalogo vuoto resta senza articoli e senza categorie.

## 3. API

Togliere `/api/v1/merceologie` e gli schemi `MerceologiaCreate`, `MerceologiaUpdate`, `MerceologiaOut` in `saas/schemas.py` e gli endpoint in `saas/main.py` (circa le righe del blocco Merceologie). L’import `core.services.merceologie` in `saas/main.py` esce insieme agli endpoint.

- [x] Aggiungere `CategoriaCreate` (`nome`, obbligatorio, massimo 80 caratteri), `CategoriaUpdate` (`nome` opzionale) e `CategoriaOut` (`id`, `nome`).
- [x] `GET /api/v1/categorie` per l’utente autenticato, elenco del tenant ordinato per nome. `POST` e `PUT` per admin e operatore, come oggi le merceologie. `DELETE /api/v1/categorie/{id}` solo admin. Categoria di un altro tenant: 404. Nome duplicato nello stesso tenant: errore leggibile, non una traccia SQL.
- [x] Il delete di una categoria referenziata da almeno un articolo risponde con errore di vincolo (`ON DELETE RESTRICT`), senza cancellare gli articoli.
- [x] In `ArticoloCreate` e `ArticoloUpdate` sostituire `categoria: str` con `categoria_id: int | None`. `ArticoloOut` e `ListinoArticoloOut` tengono `categoria` (nome o null) e aggiungono `categoria_id`.
- [x] In `saas/repositories/tracciabilita_repo.py`, `crea_articolo` e `aggiorna_articolo` scrivono `categoria_id` e rifiutano un id che non appartiene al tenant. `lista_articoli`, la select di dettaglio articolo, `lista_lotti`, `riepilogo_inventario`, `listino_operativo` e `lotti_disponibili_vendita` leggono il nome con `LEFT JOIN categorie` al posto di `a.categoria`. L’ordine di `listino_operativo` resta per nome categoria poi nome articolo.
- [x] `tests/test_tracciabilita.py` oggi si aspetta `lotti[0]["categoria"] == "Suino"` e la sottostringa `a.categoria` nella query. Aggiornare l’asserzione sulla query al join, e mantenere il nome `Suino` nel risultato.
- [x] `saas/errori_operatore.py`: togliere la voce `"merceologia": "Merceologia"` se non serve più ad altri campi; aggiungere la voce per il nome categoria se il messaggio operatore cita la colonna.

## 4. Interfaccia

La card e la sezione sono in `web/index.html` (`data-view="merceologie"`, `#view-merceologie`). La navigazione è in `web/js/core/navigation.js` (`merceologie: loadMerceologie`). Il CRUD è in `web/js/features/anagrafiche.js` (`loadMerceologie`, form `merc-*`, azioni `edit-merceologia` e `delete-merceologia`). Il contatore è `#stat-merc` in `web/index.html` e `web/js/features/dashboard.js`.

- [x] Rinominare la card Configurazioni da Merceologie a Categorie e il sottotitolo della landing che elenca «merceologie». La sezione mostra una tabella con id e nome, e un form con il solo nome. Niente select reparto, niente checkbox inventario, taglio, ingrediente base.
- [x] Puntare navigazione, caricamento tabella, salvataggio e delete a `/api/v1/categorie`. Il pulsante indietro torna a Configurazioni, come le altre anagrafiche.
- [x] Il contatore in dashboard legge `/api/v1/categorie` e l’etichetta della scheda diventa Categorie.
- [x] Nel form articolo (`#articoli-categoria` in `web/index.html`, valorizzato in `anagrafiche.js`) sostituire l’input testo con una `select`. Le opzioni arrivano da `GET /api/v1/categorie`. La prima voce è vuota e invia `categoria_id: null`. In modifica, selezionare l’`categoria_id` dell’articolo. La ricerca articoli può continuare a cercare sul nome categoria mostrato in tabella.
- [ ] Non cambiare il filtro di ingresso merce, tracciabilità e vendite: continuano a confrontare il nome `categoria` restituito dall’API. I pulsanti Bovino, Vitello, Suino, Condimento e Preparato restano quelli di `ORDINE_CATEGORIE_INGRESSO` e di `CATEGORIE_CON_PROFILO`.

## 5. Residuo Kivy da togliere

Questi moduli servivano al desktop e alle viste «Primi piatti / Secondi / Contorni». Il web non li usa per gli articoli tracciati. Toglierli solo dopo che `saas/main.py` non li importa più.

- [ ] Eliminare `core/services/merceologie.py` e `core/repositories/merceologie.py`.
- [ ] Togliere la classe `Merceologia` da `core/core_models.py` e l’export da `core/__init__.py`. Togliere `merceologie` da `core/services/__init__.py`.
- [ ] Togliere le funzioni che leggono la tabella: in `core/services/lotti.py` il blocco prodotti/merceologie (`tagli_per_merceologia`, `nome_merceologia` e l’elenco menu per merceologia); in `core/services/menu.py` i raggruppamenti per merceologia; in `core/services/tagli.py` il parametro `id_merceologia`; in `core/repositories/prodotti.py` `prodotti_per_merceologia` e `recupera_merceologia_da_id`; in `core/repositories/tagli.py` le query con `JOIN merceologie`.
- [ ] Aggiornare `tests/test_catalogo_articoli.py`, che chiama `prodotti_repo.prodotti_per_merceologia("Secondi", ...)`. Se il test copre solo il residuo Kivy, toglierlo insieme alla funzione. Se copre ancora il catalogo web, riallinearlo alle categorie.
- [ ] In `tests/test_schema_consolidation.py` togliere `merceologie` / `fk_merceologie_tenant` e l’asserzione sulla foreign key `Id_Reparto`. Aggiungere le asserzioni su `categorie` (fk verso `tenant`, unique tenant+id, unique tenant+nome) e su `fk_articoli_categoria`.
- [ ] Cercare nel repository la parola `merceologie` e aggiornare i documenti che descrivono ancora la schermata: `docs_migrazione/PIANO_RIMOZIONE_DESKTOP_KIVY.md`, `docs_migrazione/ISTRUZIONI_USO.md`, `docs_migrazione/PIANO_PRODOTTO_VENDIBILE.md`, `docs_migrazione/PUBBLICAZIONE_AWS_TEST.md`, `saas/SCHEMA_CONSOLIDATION.md`. Non riscrivere i piani storici oltre la frase che indica Merceologie come anagrafica attiva.
- [ ] Lasciare invariati `articoli_bilancia.merceologia` e la chiave `merceologia` nel payload di `genera_ddt_pdf` in `tests/test_saas_e2e.py`.

## 6. Verifica

- [ ] `tests/test_onboarding.py`, `tests/test_schema_consolidation.py` e `tests/test_tracciabilita.py` passano.
- [ ] Un laboratorio nuovo `macelleria` ha esattamente le categorie Bovino, Vitello, Suino, Condimento, Preparato. In Configurazioni, Articoli, «Mezzena di suino» mostra Suino, «Mezzena bovina» mostra Bovino, «Mezzena di vitello» mostra Vitello, «Sale» mostra Condimento, «Salsicce fresche» mostra Preparato. Il menu a tendina non è un campo testo.
- [ ] Un laboratorio nuovo `vuoto` ha zero categorie e zero articoli. Da Configurazioni si crea una categoria e la si assegna a un articolo nuovo.
- [ ] In Ingresso merce, il pulsante Suino elenca la mezzena di suino e il profilo disegno si apre. Una lavorazione propone in output gli articoli della stessa categoria dei lotti in input.
- [ ] Rinominare Suino in «Suino fresco» aggiorna l’etichetta degli articoli già collegati senza cambiare `categoria_id`. Il profilo disegno, che confronta il nome esatto `Suino`, non si apre più finché il nome non torna quello canonico: è il comportamento atteso, non un secondo codice da inventare in questo task.
- [ ] Eliminare una categoria usata da un articolo è rifiutato. Eliminare una categoria senza articoli riesce. Due categorie con lo stesso nome nello stesso tenant sono rifiutate.
