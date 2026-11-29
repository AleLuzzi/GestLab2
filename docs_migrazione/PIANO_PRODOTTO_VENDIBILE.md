# Piano prodotto: rendere GestLab vendibile

Documento di prodotto (non di implementazione codice). Descrive i miglioramenti
necessari perché GestLab sia vendibile come SaaS a macellerie che sezionano e
producono preparati da cuocere.

**Data aggiornamento:** 2026-11-21

**Canale:** SaaS multi-tenant (`saas/` + console `web/`)  
**Perimetro v1 concordato:** laboratorio (ingresso, lotti, lavorazioni,
etichette, scadenze, ricette) + vendite interne (scarico lotti, DDT, scontrino
**non fiscale**, listini).

Documenti correlati:

- [TRACCIABILITA_ARTICOLI.md](TRACCIABILITA_ARTICOLI.md)
- [PIANO_ANAGRAFICA_CLIENTI_FORNITORI.md](PIANO_ANAGRAFICA_CLIENTI_FORNITORI.md)
- [SAAS_MIGRATION_PLAN.md](SAAS_MIGRATION_PLAN.md)
- [SAAS_PRINTING_BARCODE_PLAN.md](SAAS_PRINTING_BARCODE_PLAN.md)
- [ISTRUZIONI_USO.md](ISTRUZIONI_USO.md)
- [MANUALE_UTENTE.md](MANUALE_UTENTE.md)
- [PUBBLICAZIONE_AWS_TEST.md](PUBBLICAZIONE_AWS_TEST.md)
- [CREAZIONE_NUOVO_TENANT.md](CREAZIONE_NUOVO_TENANT.md)

---

## 1. Posizionamento

GestLab è un **mini gestionale di laboratorio** per OSA (operatori del settore
alimentare) del canale macelleria / gastronomia da cuocere. Il valore da
vendere non è un ERP né una cassa fiscale, ma:

1. **Rintracciabilità a lotti** da fornitore a prodotto finito (Reg. CE 178/2002).
2. **Trasformazione** (sezionamento, macinatura, assemblaggio preparati) con
   rese e scarti.
3. **Etichettatura** dei preparati (ingredienti, allergeni, lotto, scadenza)
   in linea con lo spirito del Reg. UE 1169/2011, senza certificare la
   conformità legale al posto del cliente.
4. **Vendita interna** verso clienti anagrafici (banco, ristorazione, HORECA)
   con scarico magazzino, DDT e ricevuta **non fiscale**.

Flusso obiettivo:

```mermaid
flowchart LR
  Fornitore --> Ingresso
  Ingresso --> LottiA
  LottiA --> Lavorazione
  Lavorazione --> LottiV
  LottiV --> VenditaInterna
  VenditaInterna --> DDT
  VenditaInterna --> Scontrino
  LottiV --> Etichetta
```

Oggi questo flusso è **incompleto**: ingresso tracciato e lavorazioni esistono;
schema e API supportano alcuni metadati dei lotti, ma la UI d'ingresso non li
raccoglie ancora. Vendita, documenti persistenti, ricette e hardening SaaS
restano da completare.

---

## 2. Fuori perimetro v1

Queste voci **non** fanno parte del primo prodotto vendibile. Vanno escluse
dal contratto e dal marketing, per evitare aspettative fiscali o HACCP
complete.

| Area | Motivo |
|---|---|
| Registratore telematico / corrispettivi | Integrazione hardware certificato, normativa AdE. Lo scontrino v1 è **non fiscale**. |
| Fatturazione elettronica / SDI / FatturaPA | Progetto dedicato. I campi `pec` e `codice_destinatario` su `soggetti` restano per una fase successiva. |
| POS / pagamenti elettronici in cassa | Fuori dal nucleo laboratorio + documento di cessione. |
| Uso offline della console | Escluso dal perimetro SaaS attuale (`ISTRUZIONI_USO.md`). |
| Client desktop Kivy/Tkinter | Rimosso; unica UI supportata è la console web. |
| Software HACCP completo | CCP, audit sanitari, manuale HACCP firmato: eventuale “HACCP lite” solo se richiesto dal pilota. |
| Self-service billing (Stripe) | Dopo 1–2 clienti pilota a contratto manuale. |
| 2FA | Dopo il pilota, non bloccante per il primo contratto. |

Cosa **non** promettere in brochure: “sostituisce la cassa fiscale”, “etichetta
certificata 1169”, “HACCP conforme ASL”, “fattura elettronica inclusa”.

---

## 3. Stato attuale vs obiettivo

Legenda: **C** = coperto, **P** = parziale, **A** = assente.

### 3.1 Funzioni di dominio

| Funzione | Stato | Dove / nota |
|---|---|---|
| Login JWT, ruoli admin/operatore, tenant dal token | P | [`saas/auth.py`](../saas/auth.py): bcrypt + access/refresh; in produzione rifiuta il secret di default, coperto da `tests/test_env.py`. Reset email, policy password, rate limit sul login e rotazione/revoca dei refresh token sono attivi. Le cancellazioni e le rettifiche sono registrate in `audit_log` nella stessa transazione, coperte da `tests/test_audit.py`. |
| Tenant e utenti | P | [`saas/crea_tenant.py`](../saas/crea_tenant.py), `POST /api/v1/tenant`, `POST /api/v1/utenti`. Onboarding manuale. |
| Anagrafica clienti/fornitori (`soggetti`) | C | CRUD web e API. Soft-delete. Campi utili a FE futuri già presenti. |
| Dipendenti, reparti, categorie articoli | P | CRUD presente. `tenant_id` è obbligatorio e referenzia `tenant`. |
| Catalogo articoli | C | [`articoli`](../saas/init_database.sql) è la fonte unica per anagrafica, EAN e prezzo; `articoli_bilancia` contiene solo la configurazione Bizerba collegata all'articolo. Resta da realizzare l'export Bizerba combinato. |
| Ingresso merce tracciato → lotti `A` | C | `POST /api/v1/tracciabilita/ingressi`, UI wizard in [`web/js/features/ingresso-merce.js`](../web/js/features/ingresso-merce.js). |
| Ingresso merce legacy | P | `POST /api/v1/ingresso-merce` risponde `410 Gone` ed è escluso da OpenAPI. Il bootstrap non crea più `ingresso_merce` e archivia la tabella esistente come `ingresso_merce_legacy_archive`; resta da verificare l'esito sui database in uso. |
| Lavorazioni multi input/output/scarti → lotti `V` | C | `POST /api/v1/tracciabilita/lavorazioni`, UI [`web/js/features/tracciabilita.js`](../web/js/features/tracciabilita.js). |
| Dettaglio genealogia lotto (API) | P | `GET /api/v1/tracciabilita/lotti/{id}`. UI albero e PDF NAS/ASL assenti. |
| Scadenza, TMC, origine, lotto fornitore, temperatura d'ingresso e note lotto | P | `lotti` e le migrazioni supportano `data_scadenza` e `data_tmc` come date alternative. Il wizard raccoglie il tipo/data in ingresso; le lavorazioni consentono la dichiarazione manuale su ogni output. La scadenza trascorsa è bloccata e il TMC trascorso richiede conferma per l'uso come input. Ingredienti/etichette e conferma in una vendita persistita restano da realizzare. |
| Ricette / distinta base preparati | A | Ogni lavorazione è ad-hoc. |
| Allergeni e ingredienti strutturati | A | Etichetta: testo libero in [`web/js/features/printing.js`](../web/js/features/printing.js). |
| Inventario / rettifica giacenza | P | `movimenti_lotto.tipo = RETTIFICA` nello schema; nessuna UI né API dedicata. |
| Vendita / scarico lotti | A | [`core/services/vendite.py`](../core/services/vendite.py) può chiudere un lotto azzerandone la giacenza, ma non esiste ancora un flusso di vendita con scarico parziale e movimento `VENDITA`. |
| DDT persistente legato a lotti e cliente | A | `POST /api/v1/ddt` genera PDF da payload libero; campo `fornitore` fuorviante in vendita. |
| Scontrino non fiscale da vendita | C | `POST /api/v1/vendite/{id}/ricevuta` compone la ricevuta dal documento persistito e la accoda al Local Print Agent. La dicitura non fiscale è in testata e a piè di pagina. `POST /api/v1/scontrino` resta solo per un payload libero. |
| Menu / listino banco | C | `GET /api/v1/menu` elenca gli articoli attivi e, per default, solo quelli con almeno un lotto vendibile. Il filtro si disattiva con `solo_disponibili=false`. La configurazione Bizerba non è il catalogo. |
| Stampa locale (agent) | P | Coda `print_jobs` + [`saas/print_agent.py`](../saas/print_agent.py). Collaudo periferiche e installer Windows da fare. L'etichetta PDF parte da lotto, usa prezzo commerciale dell'articolo e dati OSA del tenant; ingredienti, allergeni e conservazione sono disponibili ma la derivazione automatica dalla ricetta resta da completare. |
| Lookup EAN | C | `GET /api/v1/articoli/ean/{codice}` legge EAN e prezzo dall'articolo. La dashboard mostra il nome, con codice, EAN e prezzo, senza serializzare il JSON. |
| Dashboard operativa | P | Conteggio anagrafiche/lotti/job in [`web/js/features/dashboard.js`](../web/js/features/dashboard.js). Niente scadenze, giacenze critiche, vendite. |
| HACCP / temperature | A | — |
| Fatturazione elettronica | A | Fuori v1. |
| Billing abbonamento SaaS | A | Fuori v1 (contratto manuale). |

### 3.2 Qualità e operatività

| Tema | Stato | Nota |
|---|---|---|
| Isolamento tenant | C | JWT porta `tenant_id`. `tenant_id` è obbligatorio con chiave esterna verso `tenant`. Un GET cross-tenant su lotti, soggetti, vendite, job di stampa e dispositivi risponde 404, coperto da `tests/test_idor.py`. |
| Pool DB / TLS | A | [`core/db.py`](../core/db.py) apre una connessione per richiesta. |
| Migrazioni | P | [`saas/init_database.sql`](../saas/init_database.sql) per installazioni nuove; [`saas/migrations/`](../saas/migrations/) da applicare a mano sui DB esistenti. Bootstrap non esegue tutte le migrazioni. |
| Test | P | Unit: soggetti, tracciabilità, ingresso, dipendenti, bootstrap. E2E [`tests/test_saas_e2e.py`](../tests/test_saas_e2e.py) **distruttivo**. |
| Produzione | P | Il profilo `GESTLAB_HOSTING=managed` separa produzione e staging: HTTPS, database remoti distinti, Secret Manager e point-in-time recovery sono obbligatori all'avvio. Le istanze AWS non sono ancora create: l'account locale non ha credenziali. |
| GDPR / legale | P | Bozze in `docs_migrazione/legale/`: informativa, DPA con il laboratorio, sub-responsabili cloud e checklist da firmare prima del primo canone. Export tenant ancora assente. |
| Manuale utente | C | [MANUALE_UTENTE.md](MANUALE_UTENTE.md) guida l'operatore da ingresso a lavorazione, etichetta e vendita. `ISTRUZIONI_USO.md` resta per sviluppatori. |

---

## 4. Debito tecnico bloccante (prima delle feature)

Senza questa unificazione i dati di produzione **non sono affidabili** e le
vendite interne non possono scaricare un magazzino unico.

### 4.1 Un solo ingresso merce

Esisteva un doppio percorso:

- `POST /api/v1/ingresso-merce` → tabella legacy `ingresso_merce`.
- `POST /api/v1/tracciabilita/ingressi` → `documenti_ingresso` + lotti `A`.

**Fatto (2026-11-07):** l'endpoint legacy restituisce `410 Gone` ed è escluso
da OpenAPI; la UI usa il flusso tracciato. Il bootstrap archivia la vecchia
tabella con una rinomina atomica, preservando tutti i dati e lo schema senza
tentare associazioni automatiche.

**Da verificare sul database esistente:** dopo il bootstrap controllare che
`ingresso_merce` non esista più, confrontare il conteggio di
`ingresso_merce_legacy_archive` con il backup e conservare l'archivio finché
non sarà decisa un'eventuale riconciliazione esplicita.

**Criterio:** un ingresso dal wizard crea lotti `A` e movimenti `INGRESSO`;
nessuna riga nuova viene scritta nell'archivio legacy.

### 4.2 Un solo catalogo e configurazione bilancia separata

Oggi:

- `articoli`: nome, codice, categoria, UM, flag input, attivo — usato da
  ingresso e lavorazioni.
- La vecchia tabella `prodotti` mescolava anagrafica e campi del tracciato
  Bizerba. Inoltre alcune query cercavano `codice` e `prezzo_kg`, colonne che
  non esistono nel suo DDL.

**Fatto (2026-11-07):** `articoli` è la fonte unica per nome, codice, categoria, unità di
misura, EAN e prezzo unitario. `articoli_bilancia` conserva solo i parametri
specifici dell'esportazione Bizerba (PLU, reparto, tara, conservazione, testi e
formati) ed è collegata con `(tenant_id, articolo_id)`. Il nome e i dati
commerciali non vanno duplicati nel profilo bilancia. La generazione dei file
Bizerba richiederà un exporter che unisca articolo e profilo; non è inclusa in
questa modifica.

Non essendoci clienti da migrare, le nuove installazioni usano direttamente lo
schema aggiornato. Un database di sviluppo già creato va aggiornato o
ricreato esplicitamente; il bootstrap non elimina la vecchia tabella né i suoi
dati.

**Criterio:** vendita, etichetta e lookup EAN usano lo stesso `articolo_id`
dei lotti; menu e lookup non leggono più la vecchia tabella `prodotti`.
L'export Bizerba che combina i dati di `articoli` e `articoli_bilancia` resta
un'attività separata; sulle installazioni esistenti la vecchia tabella e i suoi
dati non vengono eliminati automaticamente.

### 4.3 Un solo modello lotti

`GET /api/v1/lotti/aperti` (legacy) e `GET /api/v1/tracciabilita/lotti` (A/V)
non devono convivere in UI.

**Stato:** ingresso e lavorazione registrano le variazioni di giacenza e i
relativi movimenti nella stessa transazione. `chiudi_lotto` può disattivare
solo un lotto con giacenza già a zero: non modifica la quantità e non
sostituisce un flusso di vendita. I test verificano il rollback se non è
possibile registrare il movimento.

**Criterio:** [`core/services/vendite.py`](../core/services/vendite.py) non
solleva `NotImplementedError`; le giacenze aperte provengono da `lotti`.

### 4.4 Schema e migrazioni

Problemi residui in [`saas/init_database.sql`](../saas/init_database.sql):

- tabelle business legacy in `utf8mb3`;
- quantità e date spesso `varchar`;
- `tenant_id` nullable su `reparti`, `dipendenti`, `fornitori`, `merceologie`,
  `prodotti`, `progressivi`;
- FK incomplete tra merceologie/reparti/dipendenti.

**Azione:**

- PK su ogni tabella; quantità `DECIMAL(12,3)`; `tenant_id NOT NULL` + FK
  verso `tenant`;
- charset `utf8mb4`;
- processo unico: nuove installazioni da schema consolidato; esistenti solo
  via script in `saas/migrations/` (o Alembic). Documentare l’ordine. Il
  bootstrap non deve “dimenticare” migrazioni come quella soggetti.

**Criterio:** un DB nuovo e uno migrato espongono le stesse colonne usate dal
codice; nessun insert su tabelle senza PK.

### 4.5 Database e segreti

- TLS verso MySQL/RDS in produzione.
- Pool di connessioni (oggi una connect per request in `core/db.py`).
- Credenziali solo da env / Secret Manager; rimuovere il fallback
  `config.ini` in un intervento dedicato (già previsto in
  `SAAS_MIGRATION_PLAN.md`).

**Criterio:** health check verde; sotto carico le connessioni sono riusate;
deploy con credenziali protette e secret di default rifiutato se
`GESTLAB_ENV=production` (quest'ultimo controllo è già implementato).

> Aggiornamento implementativo 2026-11-07:
> - `saas/auth.py` blocca l’avvio con `JWT_SECRET` di default in `GESTLAB_ENV=production`.
> - `saas/main.py` depreca l’endpoint legacy `/api/v1/ingresso-merce` con `410 Gone` e lo nasconde dal schema OpenAPI.
> - `core/services/vendite.py` non lancia più `NotImplementedError`; la funzione di chiusura azzera giacenza e stato attivo, ma non realizza ancora una vendita né un decremento parziale.
> - `saas/init_database.sql` include il valore `VENDITA` nel `CHECK` di `movimenti_lotto.tipo` e la migrazione `saas/migrations/20261107_movimenti_lotto_vendita.sql` allinea i DB esistenti.
> - `saas/init_database.sql`, `saas/schemas.py` e il repository tracciabilità supportano scadenza, lotto fornitore, origine e temperatura d'ingresso; la migrazione `saas/migrations/20261107_lotti_metadata.sql` aggiorna i DB esistenti.
> - `data_tmc` è supportato da schema e API, con vincolo di esclusività rispetto a `data_scadenza`; `saas/migrations/20261107_lotti_tmc.sql` lo aggiunge senza aggiornare le scadenze già registrate.

---

## 5. Fase A — Laboratorio vendibile

Obiettivo: il macellaio dimostra rintracciabilità e stampa etichette credibili
sui preparati, senza Excel di appoggio.

### 5.1 Dati di lotto per la carne e i preparati

I campi `data_scadenza`, `data_tmc`, `lotto_fornitore`, `origine` e
`temperatura_ingresso` sono presenti nello schema; il wizard web raccoglie il
tipo e la data indicati dal fornitore. I lotti `V` non ereditano i metadati
dagli input: l'operatore dichiara origine e data per ogni output. La distinzione
tra scadenza e TMC segue queste regole:

- mantenere `lotti.data_scadenza` per la data di scadenza e
  `lotti.data_tmc` per il termine minimo di conservazione; sono date
  alternative, mai entrambe valorizzate sullo stesso lotto. Schema e API
  applicano il vincolo; entrambe possono essere vuote solo quando per quel
  prodotto non è prevista una data;
- all'ingresso registrare il tipo e la data riportati dal fornitore, senza
  conversioni o inferenze automatiche. I dati esistenti in `data_scadenza`
  restano invariati durante la migrazione;
- sui lotti `V`, il tipo di data è determinato per il prodotto ottenuto e la
  data è dichiarata dall'operatore per ciascun output. La data di produzione
  coincide con la data della lavorazione. Non copiare la data degli input e
  non applicare automaticamente la scadenza minima degli input: l'operatore
  verifica che gli input siano utilizzabili e stabilisce la data del prodotto
  ottenuto;
- una ricetta potrà indicare una durata in giorni solo dopo che l'OSA l'ha
  definita e approvata per il prodotto. La console potrà proporre la data
  risultante dalla data di lavorazione e dalla durata, ma l'operatore dovrà
  confermare la proposta per ogni lotto `V`; non sono previste durate
  predefinite né assegnazioni automatiche. Senza una durata approvata, la data
  è inserita manualmente oppure resta vuota se l'OSA dichiara che non è
  applicabile;
- l'origine di ciascun lotto `V` è dichiarata dall'operatore per il prodotto
  ottenuto. Non copiare né concatenare automaticamente le origini degli input:
  la genealogia conserva i lotti di provenienza e l'operatore usa tali dati
  per la dichiarazione appropriata. L'origine può restare vuota se non è
  dichiarabile; non va mai inventata o inferita dal sistema;
- dettaglio, selezione FEFO e avvisi distinguono scadenza e TMC. FEFO ordina
  per la data applicabile crescente e colloca in coda i lotti senza data;
- una scadenza trascorsa rende il lotto non selezionabile per lavorazione e
  vendita; il backend rifiuta l'input scaduto in lavorazione. Un TMC trascorso
  genera un avviso distinto e richiede conferma esplicita dell'operatore per
  l'uso in lavorazione, senza blocco automatico. Il flusso di vendita
  persistita non è ancora implementato. Queste regole operative non
  sostituiscono la valutazione dell'OSA né attestano conformità legale.

L'OSA resta responsabile di stabilire se al prodotto si applica una scadenza o
un TMC, di definire l'eventuale durata dei prodotti `V` e di determinare
l'origine dichiarabile. L'applicazione non classifica autonomamente gli
alimenti, non propone durate predefinite e non sostituisce la valutazione
dell'operatore sulla provenienza.

Restano inoltre da completare la visualizzazione dei metadati di lotto e del
riferimento DDT nel dettaglio e la temperatura d'ingresso quando applicabile.
Le note di lotto sono facoltative e descrittive (massimo 500 caratteri), si
registrano sul lotto di ingresso e non vengono propagate automaticamente ai
lotti prodotti; non costituiscono attestazioni o certificazioni.

**Criterio:** il wizard consente di registrare lotto fornitore, origine,
scadenza o TMC e, se necessario, temperatura; in dettaglio si vedono questi
dati insieme a fornitore e DDT. I `V` di una lavorazione dichiarano il tipo e
la data applicabili, oltre all'origine.

### 5.2 FEFO e alert

- Selezione lotto in lavorazione e in vendita: default al lotto che scade
  prima tra quelli con giacenza.
- Dashboard: lotti in scadenza (es. 48h / 7 giorni), giacenza a zero, job di
  stampa in errore.

**Criterio:** la dashboard non è solo un conteggio anagrafiche; un lotto in
scadenza è visibile senza aprire Tracciabilità.

### 5.3 Genealogia e export controllo

L’API di dettaglio esiste. Serve UI:

- albero **indietro**: lotto `V` → lavorazione → lotti input → documento
  ingresso → fornitore;
- albero **avanti**: lotto `A` → lavorazioni → lotti `V` → (fase B) vendite;
- export PDF “scheda lotto” per NAS/ASL (non un certificato legale).

**Criterio:** da un lotto di salsicce si arriva al DDT fornitore in meno di un
minuto, da UI e da PDF.

### 5.4 Ricette / distinta base

Per preparati da cuocere (spiedini, hamburger, involtini, salsiccia, cotolette
impanate, ecc.):

- anagrafica ricetta per tenant: articolo output, rese attese, scarto atteso;
- righe: articolo input, quantità per kg (o %) di output, obbligatorietà;
- ingredienti collegati agli articoli e allergeni scelti tra i 14 gruppi
  controllati (base per l'etichetta);
- giorni di vita del prodotto, facoltativi e maggiori di zero;
- istruzioni facoltative di conservazione e cottura, fino a 1000 caratteri.

L'OSA è responsabile di definire e verificare giorni di vita e istruzioni: il
dato della ricetta non costituisce una validazione di sicurezza alimentare e
non imposta automaticamente la scadenza del lotto. I campi sono opzionali per
le ricette esistenti e la migrazione `20261108_ricetta_allergeni_durata.sql`
preserva i dati correnti.

La registrazione lavorazione può partire dalla ricetta: precompila input
(lotti FEFO) e output; l’operatore conferma pesi reali.

**Criterio:** “Salsicce fresche” si produce da ricetta in un form guidato;
l’etichetta usa gli ingredienti della ricetta, non un campo libero vuoto.

### 5.5 Etichette da dati, non da form vuoto

La maschera Stampa consente di selezionare un lotto: denominazione, codice
interno, scadenza/TMC, origine e prezzo commerciale vengono recuperati dai dati
tenant-scoped del lotto e dell'articolo. Ingredienti, allergeni e conservazione
sono stampabili, ma l'operatore li inserisce ancora manualmente; gli admin
configurano ragione sociale, sede, laboratorio e P.IVA OSA del tenant.

Obiettivo:

- stampa da `lotto_id` (o articolo + lotto);
- testi: denominazione, ingredienti, allergeni evidenziati, lotto interno,
  scadenza, conservazione, sede OSA del tenant, peso/prezzo se noti;
- coda `print_jobs` + Local Print Agent (DYMO), come da
  `SAAS_PRINTING_BARCODE_PLAN.md`.

**Criterio:** etichetta di un preparato contiene lotto, scadenza,
ingredienti/allergeni derivati, senza ricopiarli a mano (override opzionale
solo per admin). La stampa dal lotto e il profilo OSA sono disponibili; la
derivazione da ricetta e l'invio alla coda/Local Print Agent restano da
completare.

### 5.6 Inventario

- UI rettifica: lotto, delta, motivo (inventario, calo, reso, errore).
- Movimento `RETTIFICA` già previsto dallo `CHECK` su `movimenti_lotto`.
- Conteggio fisico per articolo (somma lotti) vs teorico.

**Criterio:** una rettifica di −0,250 kg su un lotto `V` aggiorna
`quantita_disponibile` e lascia traccia; non si “corregge” editando il lotto.

### 5.7 HACCP lite (opzionale, dopo il pilota di dominio)

Solo se il primo cliente lo chiede esplicitamente:

- temperatura all’ingresso e in cella (registro giornaliero semplice);
- niente manuale HACCP, niente firme digitali ASL.

Minimo vendibile di Fase A **senza** HACCP lite: scadenze + genealogia +
etichette da ricetta.

---

## 6. Fase B — Vendite interne

Obiettivo: scaricare magazzino e documentare la cessione **senza** obbligo
fiscale RT.

### 6.1 Documento di vendita

Nuovo aggregato (nome da definire in implementazione, es. `documenti_vendita`
+ `righe_vendita`):

- tenant, data, numero da `progressivi.prog_ven` (blocco come in ingresso);
- cliente opzionale (`soggetti` con ruolo cliente) oppure “banco”;
- tipo documento: `DDT` | `RICEVUTA` (entrambi non fiscali);
- righe: `lotto_id`, `articolo_id`, quantità, UM, prezzo unitario, IVA
  informativa;
- transazione unica: decremento `quantita_disponibile`, movimento
  `VENDITA` (già ammesso dallo schema aggiornato e dalla relativa migrazione),
  chiusura lotto se giacenza a zero. Una scadenza già passata rifiuta lo
  scarico con HTTP 409 e annulla la transazione; la scadenza di oggi resta
  vendibile e il TMC trascorso non blocca la vendita.

Estendere [`core/services/vendite.py`](../core/services/vendite.py) e repository
tracciabilità; non chiudere lotti sul modello legacy.

**Criterio:** vendita di 1,5 kg da un lotto `V` riduce la giacenza di 1,5;
secondo tentativo oltre disponibilità → 409; genealogia “avanti” mostra il
documento.

### 6.2 UI Banco / Vendita (tablet)

- ricerca articolo;
- lotto proposto FEFO, cambiabile;
- quantità/peso;
- totale e stampa;
- pochi tap; niente JSON.

**Criterio:** un operatore completa una vendita a cliente anagrafico e stampa
DDT senza aprire Configurazioni.

### 6.3 Listini

Prezzo unitario commerciale sull’articolo (al kg e/o al pezzo), eventuale
listino HORECA vs banco in v1.1 se serve. IVA in stampa è **informativa**, non
certificata. `articoli_bilancia.prezzo1` è un campo del tracciato Bizerba e non
la fonte canonica del prezzo commerciale.

**Criterio:** il prezzo in vendita e in etichetta coincide con l’anagrafica
articolo.

### 6.4 DDT persistente

Oggi [`POST /api/v1/ddt`](../saas/main.py) non salva nulla e usa `fornitore`
come intestazione.

Obiettivo:

- PDF generato dal documento vendita salvato;
- destinatario = soggetto cliente (ragione sociale, indirizzo);
- mittente = dati OSA del tenant;
- righe con articolo, lotto, qta;
- numerazione progressiva per tenant;
- ristampa dalla coda / dallo storico.

**Criterio:** due click sullo stesso DDT producono lo stesso numero e le
stesse righe; il PDF non è un blob orfano.

### 6.5 Scontrino / ricevuta non fiscale

Stesso documento vendita → ESC/POS via print agent. Implementato il 14
novembre 2026: la ricevuta si genera dalle righe persistite e la ristampa non
crea un nuovo documento.

Obbligatorio in stampa (testata e piè di pagina): **“Documento non fiscale —
non sostituisce lo scontrino del registratore telematico”**.

**Criterio:** la ricevuta elenca righe e totale; un commercialista/cliente
non può confonderla con un RT.

### 6.6 Menu

`GET /api/v1/menu` è il listino operativo degli articoli attivi. Per default
(`solo_disponibili=true`) restituisce solo gli articoli con almeno un lotto
vendibile: lotto attivo, giacenza positiva e scadenza non trascorsa. Il TMC
trascorso resta vendibile, come nello scarico di vendita. Con
`solo_disponibili=false` compaiono anche gli articoli attivi senza giacenza.
Gli articoli inattivi restano esclusi. Il listino è raggruppato in UI per
categoria e non legge `articoli_bilancia`.

La composizione menu legacy (primi/secondi/contorni) resta nel repository
storico e non alimenta più l'endpoint SaaS.

**Criterio:** il banco mostra solo articoli attivi con almeno un lotto
disponibile (filtro disattivabile). Verificato il 14 novembre 2026: listino e
schermata Vendite applicano il filtro e permettono di disattivarlo. Coperto
da `tests/test_catalogo_articoli.py`.

---

## 7. Fase C — SaaS operabile

Senza questa fase si può fare un pilota assistito, non un abbonamento
ripetibile.

### 7.1 Autenticazione e ruoli

- reset password (email): `POST /auth/password-dimenticata` e
  `POST /auth/password-reimposta`. Il token è monouso, vale 60 minuti e in
  database si salva solo l'hash SHA-256. Se l'email non appartiene a un utente
  attivo la risposta è la stessa e non parte alcuna email. Senza `SMTP_HOST` e
  `SMTP_FROM` la richiesta risponde 503 prima di cercare l'utente. Se l'invio
  fallisce il token viene annullato;
- policy password: almeno 10 caratteri, una lettera e un numero. Vale per la
  creazione utente, la reimpostazione e la password iniziale del bootstrap;
- rate limit su `/auth/login`: 10 tentativi falliti per indirizzo email e 50 per IP
  nella finestra di 15 minuti (`GESTLAB_LOGIN_MAX_FALLIMENTI`,
  `GESTLAB_LOGIN_MAX_FALLIMENTI_IP`, `GESTLAB_LOGIN_FINESTRA_SECONDI`).
  L'undicesimo tentativo risponde HTTP 429, senza verificare di nuovo la
  password. Un accesso riuscito azzera solo il contatore di quell'indirizzo.
  Il contatore è in memoria di processo e si azzera al riavvio;
- rotazione refresh token e logout/revoca: il refresh è persistito solo come
  hash SHA-256 in `refresh_token`, insieme a una famiglia di sessione. Ogni
  rinnovo revoca il token presentato ed emette il successivo della stessa
  famiglia. Ripresentare un token già ruotato o revocato chiude l'intera
  famiglia, così una copia rubata non resta utilizzabile. `POST /auth/logout`
  revoca la famiglia; la reimpostazione della password revoca i refresh aperti
  dell'utente nella stessa transazione. L'access token resta valido fino alla
  scadenza;
- rifiuto JWT secret di default in produzione, coperto da `tests/test_env.py`;
- ruoli restano `admin` e `operatore` in v1;
- audit log su cancellazioni e rettifiche: `audit_log` salva tenant, email
  del JWT, azione, entità e dettaglio nella stessa transazione. Se la scrittura
  dell'audit fallisce, la modifica viene annullata. L'admin legge gli eventi
  con `GET /api/v1/audit`. Coperto da `tests/test_audit.py`.

2FA: post-pilota.

**Criterio:** password dimenticata senza accesso al DB; 10 login falliti non
restano illimitati; un refresh rubato si ruota. Verificato da
`tests/test_sessioni.py`: l'undicesimo errore riceve HTTP 429, il rinnovo
invalida il refresh precedente e il riuso revoca la famiglia.

### 7.2 Isolamento tenant

- `tenant_id` sempre dal JWT, mai dal body. I modelli di richiesta rifiutano
  il campo e l'agent di stampa filtra per il tenant del dispositivo.
  Coperto da `tests/test_tenant_authority.py`;
- `tenant_id NOT NULL` su ogni tabella che lo contiene, con chiave esterna
  verso `tenant`. La migrazione `20261114_tenant_not_null.sql` allinea i
  database esistenti e non prosegue se ci sono righe senza tenant.
  Coperto da `tests/test_schema_consolidation.py`;
- test IDOR: utente tenant A su ID di tenant B → 404 su lotti, soggetti,
  vendite, print job, dispositivi. Coperto da `tests/test_idor.py`: se la
  query non filtra il tenant del token, il test riceve il record altrui e
  fallisce.

**Criterio:** suite automatica che fallisce la build se un GET cross-tenant
restituisce 200 con dati. Verificato da `tests/test_idor.py`.

### 7.3 Onboarding

Comando interno `python -m saas.onboarding`. In una sola transazione crea il
tenant, i dati OSA (ragione sociale, sede, laboratorio e partita IVA di 11
cifre), il primo admin e il catalogo. La password segue la policy già in uso.
Un errore, inclusa un'email già presente, non lascia un tenant parziale.

Catalogo `vuoto`: nessun articolo. Catalogo `macelleria`: anagrafica di
materie prime (bovino, suino, sale) e preparati (salsicce fresche, hamburger,
arrosto), senza prezzi, EAN, lotti o giacenze. Il laboratorio li completa con
ingresso e listino. `saas/crea_tenant.py` non inserisce più l'esempio fisso.

`CREAZIONE_NUOVO_TENANT.md` descrive questo comando e il primo ingresso dalla
console. Self-service pubblico: dopo billing.

**Criterio:** un nuovo laboratorio è operativo (login + ingresso) in meno di
30 minuti di lavoro interno, senza SQL a mano. Verificato il 14 novembre 2026
sul database locale: tenant 4 con catalogo macelleria, login admin e ingresso
del lotto 1A in 0,64 secondi.

### 7.4 Produzione

Oltre Lightsail di test ([PUBBLICAZIONE_AWS_TEST.md](PUBBLICAZIONE_AWS_TEST.md)),
il profilo vendibile si attiva con `GESTLAB_HOSTING=managed`. Produzione e
staging hanno modelli distinti in `deploy/gestlab.production.env.example` e
`deploy/gestlab.staging.env.example`. L'avvio rifiuta un URL non HTTPS, un
database locale, un nome database diverso da `gestlab_production` o
`gestlab_staging`, segreti che non arrivano da Secret Manager, l'assenza di
backup con point-in-time recovery e lo stesso server database per i due
ambienti. Coperto da `tests/test_env.py` e `tests/test_db.py`.

Le risorse AWS (certificato, due database gestiti, segreti) non sono state
create: la CLI non ha credenziali su questo account. Il Lightsail di test non
imposta `GESTLAB_HOSTING` e continua a usare il database locale.

- HTTPS (dominio + Certbot o load balancer);
- DB gestito con backup automatici e point-in-time recovery;
- secret manager;
- ambiente staging;
- `/health` verifica il database e risponde 503 se non è raggiungibile. Il
  setup installa il timer `gestlab-health`, che lo richiede ogni minuto;
- log operativo su `logs/gestlab-saas.log` (metodo, percorso, stato, durata) e
  error tracking: riferimento assistenza nel log e invio a Sentry se
  `SENTRY_DSN` è configurato. Coperto da `tests/test_osservabilita.py`;
- Local Print Agent come servizio Windows `GestLabPrintAgent`: token in
  `%ProgramData%\GestLab\print-agent.env`, avvio automatico ritardato e
  riavvio se il processo termina. Procedura in
  `docs_migrazione/PRINT_AGENT_WINDOWS.md`;

**Criterio:** restore di backup di prova riuscito; agent riparte al reboot del
PC di banco; staging non è il DB di produzione. Il ripristino è stato verificato
il 14 novembre 2026: il dump del database in uso, 36 tabelle e 15046 righe, è
stato caricato in `gestlab_restore_20261114` con gli stessi conteggi, poi il
database di prova è stato eliminato. Lo stesso giorno il servizio
`GestLabPrintAgent` è risultato `AUTO_START` ritardato, in esecuzione, e di
nuovo in esecuzione dopo un riavvio del servizio.

### 7.5 Billing

Contratto manuale per i primi 1–2 pilota (bonifico, piano `tenant.piano`
già nello schema come etichetta commerciale, non stato di pagamento).
Processo operativo in `docs_migrazione/PILOTI_CONTRATTO_PAGAMENTO.md`; bozza
contratto in `docs_migrazione/legale/CONTRATTO_SAAS_PILOTA.md` § 2. Nessun
endpoint Stripe/billing nel codice; il login non blocca per mancato canone
(`tests/test_billing_fuori_v1.py`). Stripe/portale self-service: fase successiva
(`SAAS_MIGRATION_PLAN.md` Fase 7), dopo i piloti manuali.

### 7.6 GDPR e contratto

Dati personali: dipendenti, clienti, utenti, email.

- informativa privacy e base giuridica: bozza art. 13 in
  `docs_migrazione/legale/INFORMATIVA_PRIVACY.md`, con i campi del titolare
  ancora aperti;
- DPA con il cliente OSA: bozza art. 28 in
  `docs_migrazione/legale/DPA_CLIENTE_OSA.md`. Con il cloud provider non si
  scrive un testo nostro: si accetta il DPA del fornitore (AWS, SMTP, Sentry
  se acceso). Adempimenti e regioni in
  `docs_migrazione/legale/DPA_FORNITORI_CLOUD.md`;
- export dati del tenant (portabilità): l’admin scarica da console JSON o
  CSV del solo laboratorio del token (`GET /api/v1/export/tenant`). Restano
  esclusi hash delle password, token di reimpostazione, refresh token e token
  dei dispositivi di stampa. Coperto da `tests/test_export_tenant.py`;
- cancellazione conforme: anagrafiche già in soft-delete; **vietare** delete
  hard di lotti e documenti (vincoli RESTRICT già sullo schema nuovo);
- nel contratto SaaS: esclusione esplicita di validità fiscale RT/FE e di
  certificazione etichette/HACCP (clausola già nella bozza di DPA, da
  riportare nel contratto firmato).

**Criterio:** checklist legale firmata prima del primo canone
(`docs_migrazione/legale/CHECKLIST_LEGALE.md`); export JSON/CSV del tenant
eseguibile da admin. Le bozze del 21 novembre 2026 non sostituiscono la firma.

### 7.7 UX e collaudo

- lookup EAN: la dashboard mostra il nome dell'articolo, con codice, EAN e prezzo, senza `JSON.stringify`;
- errori API in italiano: le risposte applicative sono frasi; la validazione di schema diventa una frase italiana (`saas/errori_operatore.py`) e la console non mostra JSON né status HTTP inglesi;
- flussi banco/laboratorio su tablet: fino a 1024 px la navigazione sta in alto; i campi usano almeno 16 px e il focus resta sopra la tastiera; lo scanner HID (almeno 6 caratteri entro 45 ms, poi Invio) seleziona l'articolo in dashboard, ingresso e vendita. Sul campo EAN la tastiera resta chiusa finché l'operatore non preme Tastiera. Verificato il 21 novembre 2026 nel browser con viewport iPad 820×1180 e 1180×820; il tablet fisico del pilota resta nel gate;
- niente schermate da sviluppatore in produzione: con `GESTLAB_ENV=production`, `/docs`, `/redoc` e `/openapi.json` rispondono 404; staging e sviluppo locale le tengono aperte.

**Criterio:** collaudo su un tablet reale: ingresso, lavorazione da ricetta,
etichetta, vendita DDT.

### 7.8 Documentazione e test

- manuale utente (ingresso → lavorazione → etichetta → vendita): scritto in
  `MANUALE_UTENTE.md`, distinto da `ISTRUZIONI_USO.md`;
- video o sequenza screenshot per il pilota: sequenza in
  `docs_migrazione/sequenza_pilota/README.md`;
- test vendita, scadenze, isolamento tenant: `tests/test_vendite_scadenze_tenant.py`
  rifiuta la vendita di un lotto scaduto, lascia vendibili la scadenza di oggi
  e il TMC trascorso, e fallisce se una lettura o uno scarico non filtra il
  tenant del token. Eseguiti il 21 novembre 2026 insieme a vendite,
  tracciabilità, IDOR e listino: 101 test superati;
- e2e eseguito il 21 novembre 2026 solo su database sacrificabile
  `gestlab_e2e_20261121` (bootstrap + `tests/test_saas_e2e.py`, 25 controlli
  passati, DB eliminato); `data` non toccato.

**Criterio:** un nuovo operatore completa il flusso pilota col solo manuale
utente. Regressione automatica (operatore, DB sacrificabile) e scheda
`COLLAUDO_FLUSSO_MANUALE.md` verificate il 21 novembre 2026;
`tests/test_flusso_pilota_manuale.py`.

---

## 8. Ordine di lavoro consigliato

Lavorare in serie: ogni passo sblocca il successivo. Non aprire vendita
interna sul catalogo doppio.

| Ordine | Pacchetto | Fase |
|---|---|---|
| 1 | Consolidare schema/migrazioni e dati legacy; pool DB e TLS; catalogo unificato e ingresso legacy disabilitato (fatti: catalogo, endpoint legacy, secret production-safe, tipo movimento `VENDITA`) | Debito |
| 2 | UI metadati lotto, scadenze, origine, genealogia UI, etichette da lotto (parziale: campi schema/API e precompilazione stampa da `lotto_id`) | A |
| 3 | Ricette/preparati + lavorazione guidata + inventario rettifiche | A |
| 4 | Vendita interna, movimenti `VENDITA`, DDT e scontrino persistenti, UI banco | B |
| 5 | Hardening SaaS, backup, onboarding interno, GDPR, manuale, collaudo tablet | C |
| 6 | Pilota pagante (contratto manuale) | Go-live |
| 7 | Billing self-service, 2FA, HACCP lite, FE/RT | Fuori v1 |

---

## 9. Criteri di “prodotto vendibile”

Il prodotto è vendibile a un laboratorio pilota quando **tutti** i punti
seguono sono veri:

1. Un mese di ingressi e lavorazioni è registrato in GestLab senza foglio Excel
   di appoggio.
2. Da un lotto di preparato (es. salsicce) si risale al DDT fornitore in meno
   di un minuto (UI + PDF scheda lotto).
3. L’etichetta del preparato riporta ingredienti, allergeni, lotto interno e
   scadenza, stampata tramite Local Print Agent.
4. Una vendita a cliente anagrafico con DDT scarica i lotti; le giacenze restano
   coerenti con `movimenti_lotto`.
5. Lo scontrino/ricevuta reca la dicitura di documento **non fiscale**.
6. Il tenant B non legge dati del tenant A (test automatico).
7. Backup ripristinabile; JWT e password di produzione non sono i default di
   sviluppo.
8. Il contratto SaaS esclude RT, FatturaPA e certificazione legale etichette/HACCP.

Finché manca uno di questi punti, il rilascio resta **pilota tecnico**, non
prodotto in vendita.

---

## 10. Riferimenti codice (baseline 2026-11)

| Area | Path |
|---|---|
| Schema unificato | [`saas/init_database.sql`](../saas/init_database.sql) |
| API FastAPI | [`saas/main.py`](../saas/main.py) |
| Auth JWT | [`saas/auth.py`](../saas/auth.py) |
| Lotti e lavorazioni | [`saas/repositories/tracciabilita_repo.py`](../saas/repositories/tracciabilita_repo.py) |
| Vendite (solo helper di chiusura lotto; flusso vendita non implementato) | [`core/services/vendite.py`](../core/services/vendite.py) |
| Stampa PDF/ESC/POS | [`core/services/printing.py`](../core/services/printing.py) |
| Print agent | [`saas/print_agent.py`](../saas/print_agent.py) |
| DB | [`core/db.py`](../core/db.py) |
| Console | [`web/index.html`](../web/index.html), [`web/js/`](../web/js/) |
| Test tracciabilità | [`tests/test_tracciabilita.py`](../tests/test_tracciabilita.py) |
