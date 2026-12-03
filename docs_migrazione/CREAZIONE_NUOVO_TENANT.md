# Creazione di un nuovo laboratorio

Procedura interna per aprire un tenant GestLab. Il comando crea tenant, dati OSA, primo admin e catalogo in una sola operazione. Non serve eseguire SQL.

Il self-service pubblico e il billing SaaS (Stripe/portale canone) restano fuori
da questa procedura. Per i primi piloti paganti vedi
[PILOTI_CONTRATTO_PAGAMENTO.md](PILOTI_CONTRATTO_PAGAMENTO.md).

## Prima di iniziare

Servono il progetto aggiornato, l'ambiente virtuale e le variabili d'ambiente del database già usate dal backend. Raccogliere questi dati dal laboratorio:

| Dato | Vincolo |
| --- | --- |
| Nome del tenant | Obbligatorio, al massimo 255 caratteri |
| Piano | `basic`, `pro` oppure `enterprise` |
| Ragione sociale OSA | Obbligatoria |
| Sede | Indirizzo della sede, obbligatorio |
| Laboratorio | Nome del laboratorio, obbligatorio |
| Partita IVA | 11 cifre, senza prefisso |
| Email del primo admin | Non deve esistere già |
| Password del primo admin | Almeno 10 caratteri, una lettera e un numero |
| Catalogo | `vuoto` oppure `macelleria` |

`macelleria` crea le sei categorie Bovino, Vitello, Suino, Agnello, Condimento e Preparato, e inserisce 77 articoli di anagrafica già collegati a quelle categorie. Gli articoli sono in kg, senza prezzi, EAN, lotti né giacenze. I tagli sono utilizzabili come input di lavorazione. Il sale, in Condimento, è utilizzabile come input; i tre preparati no.

La migrazione `20261203_quinto_quarto_bovino.sql` aggiunge i sette prodotti del quinto quarto anche ai tenant già esistenti al prossimo bootstrap SaaS.

Bovino (35): Mezzena bovina, Collo bovino, Reale bovino, Sottospalla bovina, Fesone di spalla bovino, Cappello del prete bovino, Girello di spalla bovino, Copertina di sotto bovina, Brione bovino, Petto bovino, Fiocco bovino, Biancostato bovino, Pancia bovina, Scalfo bovino, Geretto anteriore bovino, Costata bovina, Controfiletto bovino, Filetto bovino, Scamone bovino, Fianchetto bovino, Noce bovina, Fesa bovina, Sottofesa bovina, Codone bovino, Girello bovino, Pesce bovino, Geretto posteriore bovino, Coda bovina, Fegato bovino, Lingua bovina, Guancia bovina, Cuore bovino, Rognone bovino, Trippa bovina, Animelle bovine. I prodotti del quinto quarto sono pulsanti in una griglia alla destra del profilo, non zone del disegno.

Vitello (16): Mezzena di vitello, Garretto posteriore di vitello, Pesce di vitello, Fesa di vitello, Scamone di vitello, Noce di vitello, Sottofesa di vitello, Girello di vitello, Lombo di vitello, Carrè di vitello, Coppa di vitello, Pancia di vitello, Petto di vitello, Collo di vitello, Spalla di vitello, Garretto anteriore di vitello.

Suino (13): Mezzena di suino, Coppa di suino, Lonza di suino, Filetto di suino, Costine di suino, Spalla di suino, Pancetta di suino, Guanciale di suino, Lardo di suino, Coscia di suino, Stinco di suino, Piedino di suino, Coda di suino.

Agnello (9): Agnello intero, Mezzena di agnello, Collo di agnello, Spalla di agnello, Petto di agnello, Carrè di agnello, Sella di agnello, Cosciotto di agnello, Stinco di agnello. In ingresso merce il profilo mostra i sette tagli; Agnello intero e Mezzena di agnello sono pulsanti accanto al disegno.

Condimento (1): Sale.

Preparato (3): Salsicce fresche, Hamburger di bovino, Arrosto di vitello.

Non sono nel catalogo ossobuco, braciole, filetto di vitello, fesa di spalla suina e muscolo di spalla suina: o coincidono con un taglio già presente, oppure il banco li aggiunge dopo da Configurazioni, Articoli. `vuoto` non inserisce articoli e non crea categorie: prima dell'ingresso vanno creati da Configurazioni, Articoli.

## Comando

Dalla cartella del progetto, con l'ambiente virtuale attivo:

```text
python -m saas.onboarding --nome "Macelleria Rossi" --piano basic --ragione-sociale "Rossi Carni Srl" --sede "Via Roma 1, Milano" --laboratorio "Laboratorio Rossi" --partita-iva 12345678901 --email admin@rossi.example --catalogo macelleria
```

La password non va messa nel comando: il programma la chiede due volte e non la ristampa. Il risultato atteso è simile a questo:

```text
Laboratorio creato. Tenant ID: 12
Admin ID: 20
Email: admin@rossi.example
Catalogo: macelleria (77 articoli)
```

Se un passaggio fallisce, non resta un tenant parziale. Gli errori più comuni sono:

- `La password deve contenere almeno 10 caratteri.` e gli altri messaggi della policy password.
- `La partita IVA deve essere di 11 cifre.`
- `Esiste già un utente con questa email.`
- `Le password non coincidono.` quando le due digitazioni sono diverse.

Lo script `saas/crea_tenant.py` non crea più un tenant. Rimanda a questo comando.

## Login e primo ingresso

Aprire la console e accedere con l'email e la password del primo admin. Il ruolo è `admin`.

Per registrare il primo ingresso, sempre dalla console:

1. Configurazioni, poi Clienti e fornitori. Creare un'anagrafica con il ruolo Fornitore e la casella Abilitato per ingresso merce.
2. Ingresso merce. In intestazione scegliere quel fornitore. Negli articoli scegliere la categoria e una voce del catalogo, per esempio Pancetta di suino, un taglio di bovino o un prodotto del quinto quarto bovino, un taglio di vitello, Sale oppure un preparato. Indicare la quantità e confermare il riepilogo.

Con il catalogo `vuoto` non ci sono articoli né categorie. Prima del punto 2 creare l'articolo da Configurazioni, Articoli. Non si interviene sul database.

Prezzo, ricette e altri utenti non fanno parte di questa creazione. Il prezzo si imposta sul listino prima di una vendita. Gli altri utenti si aggiungono dopo l'accesso, dalla sezione Admin.
