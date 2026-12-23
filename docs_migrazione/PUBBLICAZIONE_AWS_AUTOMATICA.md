# Pubblicazione automatica su AWS Lightsail

Gli script in `deploy/` pubblicano la console web SaaS (`saas.main:app`) su
una istanza Amazon Lightsail. È il percorso da usare per un test.

La procedura manuale equivalente resta in
[`PUBBLICAZIONE_AWS_TEST.md`](PUBBLICAZIONE_AWS_TEST.md). Restano manuali il
budget AWS, un eventuale dump locale, il Print Agent sul PC e i test in
console.

Questo Lightsail è l'ambiente di prova: database MariaDB sulla stessa
istanza, senza `GESTLAB_HOSTING`. Produzione e staging vendibili usano i
modelli in `deploy/gestlab.production.env.example` e
`deploy/gestlab.staging.env.example`.

## Script

| File | Cosa fa |
|---|---|
| `deploy/publish-lightsail.ps1` | Dal PC: crea l'istanza se manca, copia il codice, configura il server |
| `deploy/setup-server.sh` | Sull'istanza: pacchetti, MariaDB, Nginx, venv, systemd, bootstrap |
| `deploy/update-server.sh` | Aggiorna codice e dipendenze, riesegue il bootstrap, riavvia |
| `deploy/destroy-lightsail.ps1` | Elimina istanza e Static IP |
| `deploy/gestlab.env.example` | Modello delle variabili; lo script crea `deploy/gestlab.env` |

Non vengono copiati `config.ini`, `.env` locale, `venv/` né i file `.pem`.

## Prima volta

1. Account AWS con permessi Lightsail e un avviso di costo in Billing.
2. AWS CLI v2 configurato (`aws configure`). Regione consigliata:
   `eu-central-1`. Lightsail spesso non è in `eu-south-1`.
3. OpenSSH (`ssh`, `scp`) e `tar`, già presenti in Windows 10/11.

Se PowerShell blocca i `.ps1`:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

I segreti restano in `deploy/gestlab.env` (già in `.gitignore`). Alla prima
esecuzione lo script genera password del database e `JWT_SECRET` se mancano,
e imposta `GESTLAB_ENV=production`. Serve l'email dell'admin.

```powershell
cd C:\Users\Ale\GestLab2\GestLab2
.\deploy\publish-lightsail.ps1 -AdminEmail "tu@example.com"
```

Conservare `deploy/gestlab.env`: contiene la password admin se non l'hai
indicata con `-AdminPassword`.

## Deploy

Il comando sopra è il caso normale. Default:

- regione `eu-central-1`, istanza `gestlab-test`, piano `nano_3_0`, Ubuntu 24.04;
- chiave in `deploy/gestlab-test-key.pem`, Static IP `gestlab-test-ip`;
- codice del workspace locale, anche senza `git push`;
- HTTP sull'IP pubblico.

Al termine apre `http://<IP>/` e accedi con email e password admin.
`/health` deve rispondere `{"status":"ok","database":"ok"}`. Con
`GESTLAB_ENV=production`, `/docs` risponde 404.

Il primo avvio può richiedere 10–20 minuti.

Se blueprint o piano non esistono in quella regione:

```powershell
aws lightsail get-blueprints --region eu-central-1 --query "blueprints[].blueprintId" --output text
aws lightsail get-bundles --region eu-central-1 --query "bundles[].[bundleId,price]" --output table
```

Poi rilanciare con `-BlueprintId` e `-BundleId`.

## Aggiornare

Workspace locale:

```powershell
.\deploy\publish-lightsail.ps1 -UpdateOnly -Source Local
```

Da GitHub, dopo il push su `master`:

```powershell
.\deploy\publish-lightsail.ps1 -UpdateOnly -Source Git -GitRef master
```

L'aggiornamento reinstalla `requirements-web.txt`, riesegue
`python -m saas.bootstrap` e riavvia il servizio.

## HTTPS

1. Record DNS `A` verso lo Static IP.
2. Attendere la propagazione.
3. Rilanciare il setup, non solo l'update:

```powershell
.\deploy\publish-lightsail.ps1 -SkipCreate -Domain gestlab.example.com -Https
```

Certbot usa `GESTLAB_ADMIN_EMAIL`, oppure `LETSENCRYPT_EMAIL` in
`gestlab.env`.

## Parametri

| Parametro | Default | Note |
|---|---|---|
| `-Region` | `eu-central-1` | Deve supportare Lightsail |
| `-BundleId` | `nano_3_0` | |
| `-BlueprintId` | `ubuntu_24_04` | Alternativa: `ubuntu_22_04` |
| `-Source Local` | sì | Pacchetto del workspace |
| `-Source Git` | | Clone da GitHub sul server |
| `-GitRepo` / `-GitRef` | repo pubblico / `master` | Solo con `-Source Git` |
| `-SkipCreate` | | Setup su istanza già esistente |
| `-UpdateOnly` | | Solo codice, bootstrap e restart |
| `-Domain` / `-Https` | | HTTPS; il DNS deve già puntare all'IP |

## Cosa resta manuale

- Budget e Cost Explorer.
- Import di un dump locale: lo schema attuale non coincide con un database
  desktop vecchio. Il percorso supportato è un database vuoto e il bootstrap.
- Login, anagrafiche e coda di stampa in console.
- Print Agent sul PC della stampante:
  [`PRINT_AGENT_WINDOWS.md`](PRINT_AGENT_WINDOWS.md).
- Limitare SSH al proprio IP nella scheda Networking di Lightsail.

## Spegnere

Stop temporaneo: console Lightsail → Stop. Lo Static IP può continuare a
costare.

Chiusura:

```powershell
.\deploy\destroy-lightsail.ps1
```

Confermare con `s`. `-Force` salta la conferma, `-DeleteKeyPair` elimina
anche la chiave. Snapshot e DNS vanno cancellati a mano.

## Se qualcosa non va

**AccessDenied** — l'utente IAM deve gestire istanze, IP, chiavi e porte
Lightsail.

**SSH timeout** — attendere `running` e la fine di cloud-init. Controllare
porta 22 e che `deploy/<nome>-key.pem` sia la chiave giusta.

**Health check fallito** — sul server:

```bash
sudo systemctl status gestlab --no-pager
sudo journalctl -u gestlab -n 100 --no-pager
curl http://127.0.0.1:8000/health
```

`/health` risponde 503 se MariaDB non esegue `SELECT 1`.

**Bootstrap** — `DB_PWD` in `/etc/gestlab/gestlab.env` e servizio `mariadb`
attivo. `python -m saas.bootstrap` si può rilanciare.
