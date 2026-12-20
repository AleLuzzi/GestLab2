# Checklist pulizia codice ridondante

Checklist per togliere solo il codice ridondante sicuro: residuo tagli, helper JS copiati, CSS orfano e funzione inutilizzata. Le decisioni sotto sono chiuse.

## Come usarla

- Seguire i passi nell’ordine: checklist, residuo Python, funzione JS morta, CSS orfano, helper date, helper formato, modalità banco, dialog anagrafiche, download blob, wizard, SVG profilo, verifica finale.
- Eseguire un passo, verificarlo, spuntare le caselle, poi passare al successivo.
- Spuntare una voce solo dopo aver verificato il criterio indicato sulla voce stessa.

## Decisioni chiuse

- Unificare solo helper con lo stesso comportamento. `formattaQuantita` del listino in `web/js/features/menu.js` resta locale: usa 3 decimali fissi e `0,000` se il valore non è numerico.
- `formattaData` condivisa accetta il testo per valore vuoto: `"—"` in tracciabilità e dashboard, `"senza scadenza"` in vendite e documenti.
- `formattaQuantitaMilli` in vendite resta locale: divide i millesimi.
- Non toccare `.trace-type-A`, `.trace-type-V` e `.trace-history-chip-operatore`: le classi arrivano da template JS in `web/js/features/tracciabilita.js`.
- Dopo ogni modifica JS/CSS aggiornare i query string `?v=` nei moduli toccati, in `web/js/app.js`, `web/js/core/navigation.js` e `web/index.html`.
- `tests/test_tablet_ui.py` contiene già versioni cache vecchie (`ingresso-merce.js?v=20261206-3`, `vendite.js?v=20261206-2`). Allinearle alle versioni correnti nel passo in cui si toccano quei file.

## Fuori da questa checklist

- API `/api/v1/lotti/aperti` e `core.services.lotti` / `core.services.vendite.chiudi_lotto`
- CRUD `/api/v1/fornitori` e ramo `tenant_id is None` dei repository desktop
- Catalogo carcassa ripetuto in JS/Python
- Doppio generatore DDT
- `saas/crea_tenant.py`
- Copia JS/Python dei testi di denominazione bovina (anteprima banco + ricalcolo server)

## 0. Checklist

- [x] Creare `docs_migrazione/CHECKLIST_PULIZIA_RIDONDANZE.md` con decisioni, passi 1–11 e caselle `[ ]`.
- [x] Nessun altro file di prodotto in questo passo.

## 1. Residuo Python tagli e export morto

File: `core/services/tagli.py`, `core/repositories/tagli.py`, classe `Taglio` in `core/core_models.py`. Lo schema SaaS in `saas/init_database.sql` non ha la tabella `tagli`. `saas/main.py` non importa questi moduli.

- [x] Eliminare `core/services/tagli.py` e `core/repositories/tagli.py`.
- [x] Togliere la classe `Taglio` da `core/core_models.py`.
- [x] Togliere `Taglio` da `core/__init__.py`.
- [x] Togliere `"tagli"` da `core/repositories/__init__.py` e da `core/services/__init__.py`.
- [x] Togliere `"menu"` da `core/services/__init__.py`: `core/services/menu.py` non esiste.
- [x] Cercare `Taglio`, `services.tagli`, `repositories.tagli` e confermare che restano solo testi di stampa (`Articolo / Taglio`) e UI (`testoConfermaTaglio`).
- [x] Eseguire i test Python che importano `core` (`tests/test_dipendenti.py`, `tests/test_catalogo_articoli.py`).

## 2. Funzione JS inutilizzata

- [x] Togliere `OPZIONI` e `opzioniCategoriaBovina` da `web/js/features/denominazione-bovina.js`. L’ingresso usa già `opzioniCarcassaAttive` e l’API `/api/v1/categorie-carcassa`.
- [x] Lasciare `FRASI`, `denominazioneDaCategoria`, anteprima e testi di origine.
- [x] Cercare `opzioniCategoriaBovina` e confermare zero riferimenti.
- [x] Aggiornare `?v=` di `denominazione-bovina.js` e di `ingresso-merce.js`.

## 3. CSS orfano

In `web/app.css` togliere solo selettori assenti da HTML/JS:

- [x] `.ingresso-layout`, `.cargo-form`
- [x] `.ingresso-metadata-fields` e le regole media query collegate
- [x] `.ingresso-bovina`, `.ingresso-bovina-completa`, `.ingresso-stesso-paese` (in HTML c’è `id="ingress-bovina"`, non la classe)
- [x] `.ingresso-weight-row` e media query collegate
- [x] `.ingresso-rapidi`
- [x] `.summary-card`
- [x] `.sales-checkout-actions` (la UI vendite usa `.ingresso-actions` e `.sales-actions`)
- [x] `.trace-muted`, `.paesi-dialog-testo`
- [x] Nel blocco `@media (max-width: 1024px)` lasciare `.ingresso-header-fields` e togliere `.ingresso-1337` se resta senza regola base e senza uso in HTML/JS
- [x] Non toccare `.ingresso-header-fields`, `.trace-type-A`, `.trace-type-V`, `.trace-history-chip-operatore`
- [x] Aggiornare `app.css?v=` in `index.html`
- [ ] Verifica visiva: ingresso merce (4 step), vendite, tracciabilità, configurazioni. Layout e pulsanti touch invariati.

## 4. Helper date condivisi

`web/js/core/data-modale.js` esporta già `isoConOffset`. Manca la data locale di oggi.

- [ ] Esportare `dataLocaleISO()` da `data-modale.js` (stesso formato `YYYY-MM-DD` locale).
- [ ] In `web/js/features/ingresso-merce.js` importare `dataLocaleISO` e `isoConOffset`; cancellare le copie locali. Le chiamate `isoConOffset(0)` e `isoConOffset(-1)` restano valide.
- [ ] In `web/js/features/tracciabilita.js` e `web/js/features/vendite.js` sostituire `dataLocaleISO` locale con l’import.
- [ ] In `web/js/features/dashboard.js` sostituire `oggiISO` con `dataLocaleISO`.
- [ ] Aggiornare i `?v=` dei moduli toccati.
- [ ] Verifica: date di oggi in ingresso, lavorazione, vendite; chip ieri/oggi in ingresso.

## 5. Helper formato data, quantità e option

Creare `web/js/core/formato.js`:

- [ ] `formattaData(value, vuoto = "—")`: slice a 10 caratteri, `toLocaleDateString("it-IT")`, fallback al testo originale se la data non è valida.
- [ ] `formattaQuantita(value, unita = "")`: `maximumFractionDigits: 3`, come tracciabilità e dashboard.
- [ ] `creaOpzione(value, label)`.
- [ ] Usarli in tracciabilità, dashboard (`dataLocale` / `quantitaLocale`), vendite (`formattaData(..., "senza scadenza")`, `formattaDataVendita` può diventare `formattaData` con `"—"`), report (`formattaData(..., "senza scadenza")`).
- [ ] Lasciare in `menu.js` il formattatore a 3 decimali fissi.
- [ ] Lasciare `formattaQuantitaMilli` e `formattaImporto` in vendite.
- [ ] Aggiornare i `?v=`.
- [ ] Verifica: elenco lotti, scadenze dashboard, select vendite, storico documenti.

## 6. `modalitaBanco` condivisa

La stessa riga è in `data-modale.js`, `web/js/core/tastiera-testo.js` e `tracciabilita.js`:

```js
return document.body.dataset.modalita === "banco";
```

- [ ] Esportare `modalitaBanco` da `web/js/core/dom.js`.
- [ ] Sostituire le tre copie con l’import.
- [ ] In `tests/test_tablet_ui.py` aggiornare l’asserzione che oggi cerca la stringa dentro `data-modale.js`: deve accettare l’import da `dom.js` e restare vero che il banco usa `data-modalita`.
- [ ] Aggiornare i `?v=`.
- [ ] Verifica: sul banco date e testi aprono la modale; in ufficio restano i campi nativi dove già previsto.

## 7. Apertura dialog anagrafiche

`apriDialog` / `chiudiDialog` sono copiati in `web/js/features/anagrafiche.js` (con id), `web/js/features/paesi.js` e `web/js/features/categorie-carcassa.js`.

- [ ] Esportare `apriDialog(id)` e `chiudiDialog(id)` da `dom.js` (scrollTop 0, `showModal` / `close`).
- [ ] Usarli nei tre moduli. Paesi e carcassa passano `"paesi-dialog"` e `"carcassa-dialog"`.
- [ ] Non unificare il resto del CRUD: i campi sono diversi.
- [ ] Aggiornare i `?v=`.
- [ ] Verifica ufficio: nuova/modifica/annulla su paesi, categorie carcassa, dipendenti, articoli, clienti/fornitori.

## 8. Download blob

Lo stesso blocco `createObjectURL` + `<a download>` + `revokeObjectURL` è in printing, report, admin e tracciabilità.

- [ ] Aggiungere `scaricaBlob(blob, nomeFile)` in `web/js/api/client.js`, con revoke dopo 1000 ms come oggi (tranne `downloadPost` in printing, che revoca subito: allinearlo allo stesso helper).
- [ ] Usarlo in `web/js/features/printing.js`, `web/js/features/report.js`, `web/js/features/admin.js`, `tracciabilita.js`.
- [ ] Aggiornare i `?v=`.
- [ ] Verifica: etichetta PDF, DDT vendita, export tenant, scheda lotto.

## 9. Toggle wizard condiviso

`mostraStep` in ingresso e vendite ripete show/hide di `.ingresso-step` e `[data-step-indicator]`. Il codice dopo il toggle resta locale (errori, riepilogo, filiera).

- [ ] Esportare `mostraPassiWizard(pannello, numero)` da un piccolo `web/js/core/wizard.js`.
- [ ] Ingresso e vendite chiamano l’helper e tengono il proprio seguito.
- [ ] Non unificare `mostraPassoLavorazione` in tracciabilità: usa `data-trace-work-panel` e `data-trace-work-indicator`.
- [ ] Aggiornare i `?v=`. Allineare in `test_tablet_ui.py` le versioni cache di ingresso e vendite.
- [ ] Verifica: avanzamento e Indietro nei 4 step ingresso e nei 3 step vendite.

## 10. Helper SVG dei profili

`aggiungiTraccia` è identica in `web/js/catalogo-disegno/profilo-suino.js` e `web/js/catalogo-disegno/profilo-vitello.js`. Il bovino ha `aggiungiSagoma` senza parametro classe. L’agnello ha `aggiungi` più generico.

- [ ] Esportare `aggiungiTraccia(svg, d, classe)` da `web/js/catalogo-disegno/zona-util.js`.
- [ ] Usarla in suino, vitello e bovino (`aggiungiSagoma` diventa `aggiungiTraccia(..., "profilo-contorno")`).
- [ ] Lasciare `aggiungi` nell’agnello: crea nodi SVG generici (`defs`, `clipPath`, `g`).
- [ ] Aggiornare i `?v=` dei profili e di `ingresso-articoli-disegno.js` se serve.
- [ ] Eseguire `tests/test_catalogo_disegno.py`.
- [ ] Verifica: profili bovino, vitello, suino, agnello in ingresso; tap su una zona.

## 11. Verifica finale

- [ ] Cercare di nuovo le copie rimosse: `function dataLocaleISO`, `function modalitaBanco`, `function isoConOffset` locale, `opzioniCategoriaBovina`, `class Taglio`, file `tagli.py`.
- [ ] Eseguire `tests/test_tablet_ui.py`, `tests/test_catalogo_disegno.py`, `tests/test_denominazione_bovina.py`, `tests/test_lookup_ean_ui.py`.
- [ ] Giro UI sul touch 17": login, ingresso, vendita, tracciabilità, stampa etichetta, configurazioni paesi/carcassa.
- [ ] Spuntare tutte le caselle della checklist.
