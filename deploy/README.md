# Deploy

Gli script pubblicano la console web SaaS (`saas.main:app`) su Lightsail.

Uso quotidiano:
[`docs_migrazione/PUBBLICAZIONE_AWS_AUTOMATICA.md`](../docs_migrazione/PUBBLICAZIONE_AWS_AUTOMATICA.md).
Passi manuali:
[`docs_migrazione/PUBBLICAZIONE_AWS_TEST.md`](../docs_migrazione/PUBBLICAZIONE_AWS_TEST.md).

```powershell
.\deploy\publish-lightsail.ps1 -AdminEmail "tu@example.com"
.\deploy\publish-lightsail.ps1 -UpdateOnly -Source Local
.\deploy\destroy-lightsail.ps1
```

`publish-lightsail.ps1` crea `deploy/gestlab.env` se manca, imposta
`GESTLAB_ENV=production` e copia il workspace locale. Il branch Git
predefinito è `master`. Non committare `gestlab.env` né i file `.pem`.

`update-server.sh` reinstalla `requirements-web.txt`, esegue
`python -m saas.bootstrap` e riavvia il servizio.

Il Lightsail di test usa MariaDB sulla stessa istanza, senza
`GESTLAB_HOSTING`. Una connessione a localhost non richiede TLS.

Per MySQL/RDS remoto, `DB_SSL_CA` deve puntare al bundle CA del provider.
Senza CA, produzione e staging rifiutano l'avvio. Il pool è per processo,
`DB_POOL_SIZE` default 10, massimo 32.

## Produzione e staging

Il profilo vendibile è distinto dal test:

- due server, HTTPS sul proprio dominio; lo staging ha `staging` nel dominio;
- due database gestiti, `gestlab_production` e `gestlab_staging`, con backup
  e point-in-time recovery;
- password e `JWT_SECRET` da Secret Manager (`GESTLAB_SECRET_SOURCE=secrets-manager`);
- `DB_SSL_CA` valorizzato.

Modelli: `gestlab.production.env.example` e `gestlab.staging.env.example`.
Con `GESTLAB_HOSTING=managed` il processo non parte se manca uno di questi
vincoli, o se i due ambienti puntano allo stesso server database.

`/health` risponde 200 solo se il database esegue `SELECT 1`, altrimenti 503.
Il setup installa il timer `gestlab-health`, ogni minuto. Le altre richieste
vanno in `logs/gestlab-saas.log`. Con `SENTRY_DSN` e `sentry-sdk` gli errori
non gestiti possono andare a Sentry, senza dati personali di default.
