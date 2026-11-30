# 03 - How to Run and Demo

## 1. Prerequisites

| Need | Version / note |
|------|----------------|
| Python | 3.12 |
| Node.js | 20 or newer |
| MongoDB | running on `localhost:27017` |
| Internet | only for the NVIDIA LLM (the rest works offline) |
| LLM key | saved in Settings, or `LLM_API_KEY` env var, or the project-root `.key` file (never share or print it) |

## 2. One-click start (Windows)

From the project root:

| Command | Effect |
|---------|--------|
| `start.bat` | Starts Hardhat node, deploys contract, starts API, seeds demo data, starts web |
| `start.bat -Reseed` | Wipes app data and seeds demo data again |
| `start.bat -Mock` | No blockchain node; uses the simulated chain |

The script first checks MongoDB (tries to start the Windows service), installs dependencies on first run, and opens separate windows for the Hardhat node and API.

URLs:

| What | URL |
|------|-----|
| Web app | http://localhost:5180 |
| API docs (Swagger) | http://localhost:8020/docs |
| Hardhat node | http://127.0.0.1:8545 |

## 3. Manual start (three terminals)

1. Chain: in `contracts`, install packages, run `npx hardhat node`; in another shell run the deploy script against localhost.
2. API: in `backend`, create a venv, install `requirements.txt`, run uvicorn on port 8020, then run `seed.py`.
3. Web: in `frontend`, `npm install`, `npm run dev`.

Contract tests: `npm test` in `contracts`; coverage: `npm run coverage`.

## 4. Credentials

| Role | Email | Password |
|------|-------|----------|
| Super admin | `admin@chaincert.local` | `admin123` |
| Demo issuer | `demo@institute.edu` | `demo123` |

The seed also prints demo certificate IDs: 4 valid, 1 revoked, 1 expired.

## 5. Demo script (about 5 minutes)

Say the pitch first: "Only the fingerprint goes on the blockchain, so anyone can verify and nobody can quietly edit."

1. **Show the home page** and the chain badge (EVM or simulated).
2. **Log in as the issuer** and open *Issue*. Fill holder name, title, grade, optional email. Click *Issue on blockchain*.
3. **Point at the steps**: ID, PDF, pin, hash, pin metadata, on-chain, save. Explain each in one line. Show the QR and tx hash.
4. **Open the verify link** (or scan the QR with a phone on the same network). Show **Valid** and the proof panel: contract address, tx, block, hashes, CID. Explain "the page recomputes the hash and asks the contract".
5. **Verify by PDF upload**: download the PDF, upload on *Verify* then *Upload PDF*. Result **Valid**. Mention the file is hashed in the browser.
6. **Tamper demo**: edit the PDF (change any text or re-save it) and upload again. Result **Tampered**. This is the key moment. Note: the browser reads the certificate ID (pattern `CC-YYYY-XXXXXX`) from the PDF text or the file name. If it finds the ID, the file hash is compared with the on-chain hash for that ID and you see **Tampered**. If no ID can be found and the hash is unknown, the API answers "Not found - may have been altered". So keep the original file name (or an ID in the text) for the demo.
7. **Revoke**: in *Certificates*, revoke with a reason. Reload the verify page: **Revoked** with date and reason.
8. **Show a demo expired and a not-found ID** to cover all states.
9. **Admin**: log in as admin, show pending issuer requests, approve, show pause/unpause. Explain pause blocks issuing but not verification.
10. **AI Assistant**: ask "What security risks should we review before launch?". Expand the *Team trace* to show the Senior Developer delegating to specialists in parallel. Open *Team & Memory* to show memory counts growing.
11. **Settings** (admin): show provider choices (NVIDIA, Ollama, vLLM, custom) and Test connection.
12. **Optional resilience demo**: restart the Hardhat node, restart the API, and show old certificates still verify (replay).

Backup plan if anything fails: run `start.bat -Mock`, and use screenshots.

## 6. Troubleshooting

| Symptom | Cause | Fix |
|---------|-------|-----|
| Script says MongoDB not reachable | Mongo not running | Start the MongoDB service or run `mongod`; confirm port 27017 |
| API fails at startup with a Mongo timeout | Same as above | Start Mongo, restart API |
| "Port already in use" (5180, 8020, 8545) | Another process holds the port | Find it with `netstat -ano` and stop it, or close old ChainCert windows |
| Badge shows simulated chain though you wanted EVM | Hardhat node not running or contract not deployed | Start node, run deploy, restart API (auto mode re-checks at startup) |
| After restarting Hardhat, old certs "not found" | Node state is in memory | Redeploy, then restart the API; replay restores everything from Mongo |
| Contract address changed | Fresh deploy | Restart API so it reloads `shared/deployments/31337.json` |
| Frontend shows "Cannot reach the server" | Backend down or wrong port | Check API window; confirm 8020 and the Vite proxy |
| AI replies with an error about key | No API key | Save key in Settings, or set `LLM_API_KEY`, or place it in the `.key` file |
| HTTP 410 or "model not found" from LLM | Model retired or misspelled | In Settings choose *Fetch models* and pick a live model; default is `nvidia/nemotron-3-ultra-550b-a55b` |
| HTTP 429 | Rate limited by provider | Wait and retry |
| Seed data missing | Seed not run | `start.bat -Reseed` |
| QR opens wrong host on phone | `PUBLIC_APP_URL` is localhost | Set `PUBLIC_APP_URL` to your PC's LAN address in `backend/.env` and restart |

## 7. Switching the LLM provider

In **Settings** (admin only):

| Provider | Base URL | Notes |
|----------|----------|-------|
| NVIDIA NIM (default) | `https://integrate.api.nvidia.com/v1` | needs API key |
| Ollama | `http://localhost:11434/v1` | run `ollama serve`, pull a model, no key needed |
| vLLM | `http://localhost:8000/v1` | start vLLM server; that is why the API uses 8020, not 8000 |
| Custom | any OpenAI-compatible URL | enter URL, model, key |

Steps: choose provider, click *Fetch models*, choose a model, set temperature and max tokens, click *Test connection*, then *Save*. The key is stored encrypted and is never sent back to the browser.

## 8. Environment variables you may be asked about

`MONGO_URL`, `MONGO_DB`, `SECRET_KEY`, `JWT_EXPIRE_MINUTES`, `CHAIN_MODE` (auto, evm, mock), `RPC_URL`, `CHAIN_ID`, `DEPLOYMENT_FILE`, `ADMIN_PRIVATE_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `PINATA_JWT`, `PUBLIC_APP_URL`, `CORS_ORIGINS`, `LLM_PROVIDER`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`. All live in `backend/.env` (template: `.env.example`).
