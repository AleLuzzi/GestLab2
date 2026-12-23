# Pubblicazione di GestLab2 su AWS per test

Guida per pubblicare la console web SaaS (`saas.main:app`, cartella `web/`)
su una istanza Amazon Lightsail. Per il lavoro quotidiano usare gli script
in [`PUBBLICAZIONE_AWS_AUTOMATICA.md`](PUBBLICAZIONE_AWS_AUTOMATICA.md).
Questa pagina resta il riferimento se serve fare i passi a mano.

Non serve Kivy sul server. Il database di test sta sulla stessa istanza.
Produzione e staging vendibili sono un altro profilo (`GESTLAB_HOSTING=managed`)
e non si configurano con questa guida.

## Architettura

- Lightsail Linux, Ubuntu LTS
- FastAPI/Uvicorn, Nginx, MariaDB locale
- HTTPS con Certbot quando c'è un dominio

È la scelta più economica compatibile con il codice attuale: i repository
usano MySQL, `saas.main:app` serve API e frontend, il Print Agent fa polling
sul backend. Lambda o RDS non pubblicano questo codice così com'è.

I prezzi dipendono da regione, account e data. Controllare la console AWS e
creare un budget con notifica email. Il budget non spegne le risorse.

## Prima di partire

Servono account AWS, PowerShell, e un backup se esistono dati locali.
Opzionale: AWS CLI (`aws configure`) e un dominio per HTTPS.

Dalla root del progetto, solo su un database di test:

```powershell
Set-Location C:\Users\Ale\GestLab2\GestLab2
python tests\test_saas_e2e.py
```

Il test ricrea tabelle SaaS. Non eseguirlo sui dati reali.

`config.ini` può contenere password. Non copiarlo sul server e non metterlo
in Git. Sul server valgono solo le variabili d'ambiente. Modello:
`deploy/gestlab.env.example`.

```text
GESTLAB_ENV=production
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=gestlab
DB_USER=gestlab_app
DB_PWD=<password-lunga>
JWT_SECRET=<segreto-casuale>
GESTLAB_ADMIN_EMAIL=<email-admin>
GESTLAB_ADMIN_PASSWORD=<password-admin>
GESTLAB_TENANT_NOME=Laboratorio Test AWS
```

`GESTLAB_ENV=production` chiude `/docs`, `/redoc` e `/openapi.json`.
In produzione l'avvio rifiuta un `JWT_SECRET` di sviluppo.

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

## Istanza e accesso

1. Lightsail → Create instance: Linux, Ubuntu LTS, piano piccolo, nome
   `gestlab-test`, chiave SSH.
2. Assegnare uno Static IP.
3. Lasciare la porta 22 per la manutenzione; aprire 80 e 443. Non aprire 3306.

```powershell
ssh -i C:\percorso\lightsail-key.pem ubuntu@<IP_STATICO>
```

I comandi successivi sono sulla shell Ubuntu, salvo diversa indicazione.

## Server, database, codice

```bash
sudo apt update
sudo apt upgrade -y
sudo apt install -y python3 python3-venv python3-pip git nginx mariadb-server curl
sudo systemctl enable --now mariadb
sudo systemctl enable --now nginx
```

```bash
sudo mariadb
```

```sql
CREATE DATABASE gestlab CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'gestlab_app'@'127.0.0.1' IDENTIFIED BY '<PASSWORD_DB>';
GRANT ALL PRIVILEGES ON gestlab.* TO 'gestlab_app'@'127.0.0.1';
FLUSH PRIVILEGES;
EXIT;
```

Copiare il codice in `/opt/gestlab/app`. Da Git:

```bash
sudo mkdir -p /opt/gestlab
sudo chown ubuntu:ubuntu /opt/gestlab
git clone --branch master https://github.com/AleLuzzi/GestLab2.git /opt/gestlab/app
```

Oppure caricare un archivio senza `venv/`, `.env`, `config.ini` e dump.

```bash
cd /opt/gestlab/app
python3 -m venv .venv
.venv/bin/pip install --upgrade pip
.venv/bin/pip install -r requirements-web.txt
```

Non installare Kivy sul server di test.

## Variabili e bootstrap

```bash
sudo install -d -m 750 /etc/gestlab
sudo nano /etc/gestlab/gestlab.env
sudo chown root:ubuntu /etc/gestlab/gestlab.env
sudo chmod 640 /etc/gestlab/gestlab.env
sudo cp /etc/gestlab/gestlab.env /opt/gestlab/app/.env
sudo chown ubuntu:ubuntu /opt/gestlab/app/.env
sudo chmod 640 /opt/gestlab/app/.env
```

Il servizio systemd legge `/etc/gestlab/gestlab.env`. La copia in `.env`
serve ai comandi lanciati a mano dalla root del progetto.

Su database vuoto:

```bash
cd /opt/gestlab/app
set -a && . /etc/gestlab/gestlab.env && set +a
. .venv/bin/activate
python -m saas.bootstrap
```

Il bootstrap esegue `saas/init_database.sql`, applica le migration in
`saas/migrations/` non ancora registrate, crea `schema_migrations`, tenant e
admin. È idempotente. Non usare le password di default del modulo.

Dopo un bootstrap pulito ci si aspettano **32 tabelle**: 31 da
`init_database.sql` più `schema_migrations`. Se esisteva la vecchia
`ingresso_merce`, compare anche `ingresso_merce_legacy_archive`.

```bash
mariadb -h 127.0.0.1 -u gestlab_app -p gestlab \
  -e "SHOW TABLES; SELECT id, nome FROM tenant; SELECT id, email, ruolo FROM utenti;"
```

Un dump del database desktop locale non è un backup dello schema SaaS
attuale (`categorie`, `paesi`, `tenant_id` obbligatorio, e così via). Il
bootstrap si ferma se restano righe senza `tenant_id`. Per un test, partire
da database vuoto. Un recupero dati va fatto a parte, su una copia.

## Servizio e Nginx

`/etc/systemd/system/gestlab.service`:

```ini
[Unit]
Description=GestLab SaaS FastAPI
After=network.target mariadb.service
Requires=mariadb.service

[Service]
Type=simple
User=ubuntu
Group=ubuntu
WorkingDirectory=/opt/gestlab/app
EnvironmentFile=/etc/gestlab/gestlab.env
ExecStart=/opt/gestlab/app/.venv/bin/python3 -m uvicorn saas.main:app --host 127.0.0.1 --port 8000
Restart=always
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now gestlab
curl http://127.0.0.1:8000/health
```

`/health` risponde 200 solo se il database esegue `SELECT 1`; altrimenti 503
con `status` `degraded`. Gli script di setup installano anche il timer
`gestlab-health`, che richiede l'endpoint ogni minuto.

`/etc/nginx/sites-available/gestlab`:

```nginx
server {
    listen 80;
    server_name <DOMINIO_O_IP>;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

```bash
sudo ln -sfn /etc/nginx/sites-available/gestlab /etc/nginx/sites-enabled/gestlab
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

Aprire `http://<IP_STATICO>/`. Frontend e API sono sulla stessa origine.

Con un record DNS `A` verso lo Static IP:

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d <DOMINIO>
sudo certbot renew --dry-run
```

## Dopo il deploy

1. Aprire la console e fare login con l'admin.
2. `/docs` deve rispondere 404 «Non disponibile.»
3. `/health` deve rispondere ok.
4. Creare un record, ricaricare, verificare che resti.
5. Controllare la coda di stampa senza stampante reale.

```powershell
$body = @{ email = '<EMAIL_ADMIN>'; password = '<PASSWORD_ADMIN>' } | ConvertTo-Json
$login = Invoke-RestMethod -Uri 'https://<DOMINIO>/auth/login' `
  -Method Post -ContentType 'application/json' -Body $body
$headers = @{ Authorization = "Bearer $($login.access_token)" }
Invoke-RestMethod -Uri 'https://<DOMINIO>/api/v1/dipendenti' -Headers $headers
```

Aggiornamento manuale del codice:

```bash
cd /opt/gestlab/app
git pull
.venv/bin/pip install -r requirements-web.txt
set -a && . /etc/gestlab/gestlab.env && set +a
.venv/bin/python -m saas.bootstrap
sudo systemctl restart gestlab
```

Il Print Agent resta sul PC della stampante. Procedura:
[`PRINT_AGENT_WINDOWS.md`](PRINT_AGENT_WINDOWS.md).

## Sicurezza minima

- Utente applicativo, non `root`. Porta 3306 chiusa.
- HTTPS prima di dati personali reali.
- `JWT_SECRET` lungo e casuale. Niente `.env` o dump in Git.
- SSH ristretto al proprio IP quando possibile.
- Snapshot Lightsail prima di modifiche allo schema.

## Spegnere

Stop istanza: lo Static IP può continuare a costare.

Chiusura: backup se serve, poi eliminare istanza, Static IP, snapshot e DNS.
Controllare Billing dopo la cancellazione.

```powershell
aws lightsail delete-instance --instance-name gestlab-test --region <REGIONE>
```

La cancellazione è distruttiva.

## Dopo il test

Quando il servizio deve diventare vendibile: database gestito distinto per
produzione e staging, HTTPS, Secret Manager, backup con point-in-time
recovery. I vincoli sono in `deploy/README.md`. Non è questo Lightsail di
prova.
