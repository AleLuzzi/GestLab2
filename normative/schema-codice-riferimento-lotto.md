# Codice di riferimento e lotto interno

Schema per la carne bovina in ingresso e dopo la lavorazione.

Il **codice di riferimento** resta quello dell'animale o del gruppo. Il numero `A` o `V` è il lotto che GestLab assegna a ogni riga e cambia a ogni lavorazione.

Gli esempi sono di scenario, con lo stesso formato usato nei controlli del programma (`IT 011 123456`).

## Quarto di un solo capo, sezionato in macelleria

Un capo entra come quarto. I tagli ricavati in laboratorio prendono lotti nuovi e tengono lo stesso auricolare.

```text
Un capo: auricolare IT 011 123456
        |
        v
Ingresso: quarto posteriore
lotto 12A
RIF. IT 011 123456
        |
        +---------------------------+
        |                           |
        v                           v
Lavorazione: lombata          Lavorazione: costata
lotto 4V                      lotto 5V
RIF. IT 011 123456            RIF. IT 011 123456
```

## Tagli già sezionati da un laboratorio

Più capi sono già stati raggruppati. Lombata e scamone arrivano con lo stesso codice di gruppo e ricevono due lotti di ingresso distinti.

```text
Laboratorio: gruppo G-44821
più capi già sezionati
        |
        +---------------------------+
        |                           |
        v                           v
Ingresso: lombata             Ingresso: scamone
lotto 13A                     lotto 14A
RIF. G-44821                  RIF. G-44821
```

## Riepilogo

| Cosa arriva in macelleria | Codice di riferimento da scrivere | Lotto assegnato da GestLab | Cosa resta sul taglio esposto |
| --- | --- | --- | --- |
| Quarto posteriore di un solo capo, poi sezionato in laboratorio | Auricolare `IT 011 123456` | `12A` sul quarto; `4V` sulla lombata e `5V` sulla costata | `RIF. IT 011 123456` su entrambi i tagli |
| Lombata e scamone già sezionati, stesso documento di un laboratorio | Codice del gruppo sul documento, `G-44821` | `13A` sulla lombata e `14A` sullo scamone | `RIF. G-44821` su entrambi |
| Due quarti di due capi diversi | `IT 011 123456` sul primo e `IT 022 654321` sul secondo | Un progressivo `A` per ciascun quarto | Ogni taglio ricavato tiene l'auricolare del proprio capo |

## Come leggerlo

- Il codice di riferimento si scrive per ogni carne bovina ricevuta: carcassa, quarto o taglio già sezionato.
- Se il pezzo viene da un solo capo, si scrive il codice auricolare.
- Se il laboratorio ha raggruppato più capi, si scrive il codice del gruppo indicato sul documento.
- `12A` collega il quarto al documento di ingresso. `4V` e `5V` sono i tagli ricavati da quel quarto.
- In etichetta `LOTTO` è il progressivo GestLab. `RIF.` è il codice di riferimento.
