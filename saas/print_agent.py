"""Local Print Agent per GestLab SaaS.

Piccolo processo che gira sul PC del punto vendita (o in cucina) e:
1. Polling periodico della coda di stampa remota (``/agent/next-job``).
2. Per ogni job accodato, genera il documento (PDF/ESC-POS) con il service
   layer del core e lo invia alla stampante fisica locale.
3. Segnala al backend l'esito (done/error).

Autenticazione: il token del dispositivo viene fornito in fase di avvio
(da variabile d'ambiente in produzione; da ``config.ini`` solo in sviluppo).

Avvio::

    python -m saas.print_agent --token <TOKEN_DISPOSITIVO> [--interval 5]

In sviluppo è possibile leggere il token da ``config.ini``:

    [Stampante]
    agent_token = <TOKEN_DISPOSITIVO>
"""

import argparse
import base64
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.request

# Import del service layer di stampa (reusa il core applicativo).
from core.services import printing as printing_service

DEFAULT_BASE_URL = os.environ.get("GESTLAB_API_URL", "http://localhost:8000")


def _leggi_token_config():
    """Legge il token dispositivo dalla sezione [Stampante] di config.ini."""
    from core.env import is_deployed_environment

    if is_deployed_environment():
        return os.environ.get("GESTLAB_AGENT_TOKEN", "")

    try:
        from core.config import get_config
        cfg = get_config()
        if "Stampante" in cfg:
            return cfg["Stampante"].get("agent_token", "")
    except Exception:
        pass
    return os.environ.get("GESTLAB_AGENT_TOKEN", "")


class PrintAgent:
    """Polling loop che scarica ed esegue i job di stampa."""

    def __init__(self, base_url, token, interval=5.0):
        self.base_url = base_url.rstrip("/")
        self.token = token
        self.interval = interval
        self._stop = threading.Event()

    def ferma(self):
        """Chiede l'uscita dal ciclo. Il servizio Windows la usa allo stop."""
        self._stop.set()

    # ------------------------------------------------------------------ #
    #  HTTP helpers
    # ------------------------------------------------------------------ #
    def _get(self, path):
        url = f"{self.base_url}{path}"
        req = urllib.request.Request(url, headers={"Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            print(f"[agent] HTTP {e.code} su {path}", flush=True)
            return None
        except Exception as e:
            print(f"[agent] Errore rete su {path}: {e}", flush=True)
            return None

    def _post(self, path, data=None):
        url = f"{self.base_url}{path}"
        body = json.dumps(data or {}).encode("utf-8")
        req = urllib.request.Request(
            url, data=body, headers={"Content-Type": "application/json"}
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            print(f"[agent] HTTP {e.code} su {path}", flush=True)
            return None
        except Exception as e:
            print(f"[agent] Errore rete su {path}: {e}", flush=True)
            return None

    # ------------------------------------------------------------------ #
    #  Esecuzione dei job
    # ------------------------------------------------------------------ #
    def _esegui_job(self, job):
        """Genera e stampa il documento per il job dato. Ritorna True se ok."""
        tipo = job.get("tipo")
        payload = job.get("payload", "")

        try:
            if tipo == "ddt":
                data = json.loads(payload)
                pdf = printing_service.genera_ddt_pdf(
                    numero=data.get("numero", ""),
                    data=data.get("data"),
                    fornitore=data.get("fornitore", ""),
                    righe=data.get("righe", []),
                )
                return self._stampa_pdf(pdf, "ddt.pdf")

            if tipo == "etichetta":
                data = json.loads(payload)
                printer_name = job.get("stampante_dymo")
                if not printer_name:
                    print(
                        "[agent] Nessuna stampante DYMO configurata per il dispositivo",
                        flush=True,
                    )
                    return False
                pdf = printing_service.genera_etichetta_dymo_pdf(
                    plu=data.get("plu", ""),
                    prodotto=data.get("prodotto", ""),
                    prezzo_kg=data.get("prezzo_kg", ""),
                    ingredienti=data.get("ingredienti", ""),
                    codice=data.get("codice", ""),
                    lotto=data.get("lotto", ""),
                    scadenza=data.get("scadenza", ""),
                    origine=data.get("origine", ""),
                    indicazione_eta=data.get("indicazione_eta", ""),
                    codice_riferimento=data.get("codice_riferimento", ""),
                    bollo_macello=data.get("bollo_macello", ""),
                    paese_sezionamento=data.get("paese_sezionamento", ""),
                    bollo_sezionamento=data.get("bollo_sezionamento", ""),
                    allergeni=data.get("allergeni", []),
                    conservazione=data.get("conservazione", ""),
                    osa=data.get("osa", ""),
                    peso=data.get("peso", ""),
                )
                return self._stampa_pdf(
                    pdf, "etichetta.pdf", printer_name=printer_name
                )

            if tipo == "scontrino":
                data = json.loads(payload)
                escpos = printing_service.genera_scontrino_escpos(
                    testata=data.get("testata", ""),
                    righe=data.get("righe", []),
                    totale=data.get("totale", "0.00"),
                    iva=data.get("iva", "0.00"),
                    avviso=data.get("avviso", ""),
                )
                return self._stampa_escpos(escpos)

            print(f"[agent] Tipo job sconosciuto: {tipo}", flush=True)
            return False
        except Exception as e:
            print(f"[agent] Errore esecuzione job {job.get('id')}: {e}", flush=True)
            return False

    def _stampa_pdf(self, pdf_bytes, filename, printer_name=None):
        """Invia il PDF al driver Windows; senza driver il job fallisce."""
        if printing_service.stampa_pdf_via_win32(
            pdf_bytes, nome_file=filename, printer_name=printer_name
        ):
            print(f"[agent] PDF stampato ({len(pdf_bytes)} bytes)", flush=True)
            return True
        print("[agent] Il driver non ha accettato il job PDF", flush=True)
        return False

    def _stampa_escpos(self, escpos_bytes):
        """Stampa ESC/POS via win32 raw (se disponibile), altrimenti file."""
        try:
            import win32print
            handle = win32print.OpenPrinter(win32print.GetDefaultPrinter())
            try:
                win32print.StartDocPrinter(handle, 1, ("scontrino", None, "RAW"))
                win32print.StartPagePrinter(handle)
                win32print.WritePrinter(handle, escpos_bytes)
                win32print.EndPagePrinter(handle)
                win32print.EndDocPrinter(handle)
            finally:
                win32print.ClosePrinter(handle)
            print(f"[agent] Scontrino stampato ({len(escpos_bytes)} bytes)", flush=True)
            return True
        except Exception:
            path = os.path.join(os.path.expanduser("~"), "scontrino.bin")
            with open(path, "wb") as f:
                f.write(escpos_bytes)
            print(f"[agent] Fallback: scontrino salvato in {path}", flush=True)
            return True

    # ------------------------------------------------------------------ #
    #  Loop principale
    # ------------------------------------------------------------------ #
    def run(self):
        """Avvia il ciclo di polling finché non arriva uno stop."""
        print(f"[agent] Avvio Local Print Agent -> {self.base_url}", flush=True)
        print(f"[agent] Polling ogni {self.interval}s (Ctrl+C per fermare)", flush=True)

        while not self._stop.is_set():
            try:
                resp = self._get(f"/agent/next-job?token={self.token}")
                job = (resp or {}).get("job") if resp else None

                if job:
                    job_id = job["id"]
                    ok = self._esegui_job(job)
                    if ok:
                        self._post(f"/agent/{job_id}/done", {"token": self.token})
                        print(f"[agent] Job {job_id} completato", flush=True)
                    else:
                        self._post(f"/agent/{job_id}/error", {
                            "token": self.token, "detail": "stampa fallita"
                        })
                        print(f"[agent] Job {job_id} in errore", flush=True)
                # else: nessun job; attendi il prossimo ciclo
            except KeyboardInterrupt:
                print("\n[agent] Stop richiesto dall'utente", flush=True)
                break
            except Exception as e:
                print(f"[agent] Errore loop: {e}", flush=True)

            self._stop.wait(self.interval)


def main():
    parser = argparse.ArgumentParser(description="Local Print Agent GestLab")
    parser.add_argument("--token", default="", help="Token dispositivo di stampa")
    parser.add_argument("--url", default=DEFAULT_BASE_URL, help="URL base del backend SaaS")
    parser.add_argument("--interval", type=float, default=5.0, help="Intervallo di polling (s)")
    args = parser.parse_args()

    token = args.token or _leggi_token_config()
    if not token:
        print("ERRORE: nessun token dispositivo fornito (--token o config.ini).", flush=True)
        sys.exit(1)

    agent = PrintAgent(args.url, token, args.interval)
    try:
        agent.run()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
