# GridGuard Mesh demo

A local, no-dependency prototype of the GridGuard Mesh flow from the supplied pitch deck and architecture diagram. It demonstrates retrofit edge checks, regional anomaly correlation, a human review gate, and the opt-in customer portal.

The `site/` folder is the GitHub Pages version. It runs entirely in the browser and keeps demo state in that browser's local storage. The local Python version below uses the same interface with a small local API and SQLite store.

## Run it

Requires Python 3.10 or newer. No packages need to be installed.

From PowerShell:

```powershell
cd path\to\gridguard-mesh-demo
python .\server.py
```

Then open [http://127.0.0.1:8000](http://127.0.0.1:8000). Stop the server with `Ctrl+C`. The demo database is created in `data\gridguard-demo.sqlite3` on first launch.

## What is implemented

| Architecture layer | Demo behavior |
| --- | --- |
| Customer DER assets | Nine simulated EV chargers, heat pumps, rooftop PV inverters, batteries, and HEMS devices across three feeder zones. |
| Layer 1 — edge gateway | OCPP, SunSpec Modbus, and vendor API adapter labels; signed-command check; rated-power and ramp-rate rules; local safe fallback. The local Python mode uses a demo HMAC check; the Pages mode scripts the pass/fail result in the browser. |
| Layer 3 — regional correlation | Pseudonymous anomaly flags; deterministic rule opens a review incident after three or more distinct gateways flag within two minutes. |
| Human review | Confirm and escalate or dismiss incidents. The review action records a disposition and never issues device control. |
| Layer 4 — registration | Local opt-in registration for the illustrative incentive flow. |
| External integrations | SCADA/DMS, NIS2, VPP, and billing connectors are shown as adapter placeholders only. |

Use **Command pathway simulator** on the Overview screen to exercise valid dispatch, a forged command, an out-of-envelope command, lost connectivity, or a coordinated pattern. A coordinated scenario blocks three simulated commands on one feeder and opens a regional review item.

## Privacy boundary in the demo

Edge configuration, device readings, target setpoints, and raw asset identifiers remain in the local SQLite store. Regional-facing API responses expose stable pseudonyms, device class/protocol, feeder labels, aggregate status, anomaly flags, and command outcomes without the requested setpoint. The browser and API run on the same local machine for this prototype, so the SQLite file is a convenient combined demo store rather than a production edge/cloud deployment.

## Important limits

- This is a simulation. It has no physical device connections and sends no commands to a grid or DER asset.
- The local HMAC key and seeded fleet are demonstration values. Production deployments need managed device identity, asymmetric signature verification, protected key storage and rotation, authenticated operator access, a reviewed safe-state policy per device, and tamper-resistant audit storage.
- Protocol and external-system integrations are placeholders, not working OCPP, Modbus, SCADA, NIS2, VPP, or billing connectors.
- The correlation threshold is a simple demonstration rule, not a validated detector or incident-response policy.
- No claim of GDPR, NIS2, RED, or other certification/compliance is made by this prototype.

## GitHub Pages deployment

The repository includes a GitHub Actions workflow that deploys `site/` on each push to `main`. Set the repository's Pages source to **GitHub Actions** if GitHub does not select it automatically. The Pages website is public; the browser-only simulator does not send its demo state to a backend.

Pages demo state is saved in the current browser's local storage. Clear site data for the Pages URL to reset it.

## Local endpoints

- `GET /api/status`, `/api/assets`, `/api/events`, `/api/incidents`, `/api/audit`
- `POST /api/commands/simulate` — body: `{"scenario":"spoofed","asset_id":"node-…"}`
- `POST /api/incidents/{id}/review` — body: `{"decision":"confirmed"}` or `{"decision":"dismissed"}`
- `POST /api/registration` — body: `{"alias":"Home 047","feeder":"Feeder North","incentive_opt_in":true}`

The server binds to `127.0.0.1` by default. `GRIDGUARD_HOST` and `GRIDGUARD_PORT` can override the bind address and port for local development.

