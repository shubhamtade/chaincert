<p align="center"><img src="docs/media/banner.png" alt="ChainCert: blockchain-verified certificates" width="100%"></p>

<p align="center"><b>Issue tamper-proof certificates. Verify them in seconds by QR, ID or PDF, with no login and no wallet.</b></p>

<p align="center">
  <img src="https://img.shields.io/badge/Solidity-0.8.24-363636?logo=solidity&logoColor=white" alt="Solidity">
  <img src="https://img.shields.io/badge/Hardhat-FFF100?logo=hardhat&logoColor=black" alt="Hardhat">
  <img src="https://img.shields.io/badge/OpenZeppelin-v5-4E5EE4?logo=openzeppelin&logoColor=white" alt="OpenZeppelin">
  <img src="https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white" alt="Python">
  <img src="https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white" alt="FastAPI">
  <img src="https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white" alt="MongoDB">
  <img src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black" alt="React">
  <img src="https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white" alt="Vite">
  <img src="https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS">
  <img src="https://img.shields.io/badge/ethers.js-v6-2535A0?logo=ethereum&logoColor=white" alt="ethers.js">
  <img src="https://img.shields.io/badge/IPFS-65C2CB?logo=ipfs&logoColor=white" alt="IPFS">
  <img src="https://img.shields.io/badge/tests-29_passing-brightgreen" alt="29 tests passing">
  <img src="https://img.shields.io/badge/coverage-100%25-brightgreen" alt="100% coverage">
</p>

---

## Demo

<p align="center"><img src="docs/media/demo-preview.gif" alt="ChainCert preview: issue a certificate, then verify it" width="100%"></p>

[![Watch the full demo](docs/media/demo-thumbnail.png)](docs/media/demo.mp4)

▶ Full 2-minute walkthrough (1080p MP4)

---

## Contents

- [Overview](#overview)
- [Key features](#key-features)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Who it's for](#who-its-for)
- [Getting started](#getting-started)
- [Project structure](#project-structure)
- [Smart contract](#smart-contract)
- [API overview](#api-overview)
- [Testing](#testing)
- [AI Dev Team](#ai-dev-team)
- [Roadmap and known limitations](#roadmap-and-known-limitations)
- [Author](#author)

---

## Overview

**ChainCert** is a web platform where institutions issue digital certificates and anyone can verify them in seconds.

Each certificate is a PDF with a QR code. Its fingerprint (a hash) and its status are recorded on a blockchain. Nobody can quietly edit or fake a certificate.

### The problem

- **Fake certificates are easy to make.** Paper and plain PDFs can be edited with any PDF editor.
- **Manual checks are slow.** Employers email or call the institution. It takes days and staff time.
- **Central sites are a single point of failure.** If the issuer's portal is hacked or shut down, the proof is lost.
- **Revoking is hard.** Institutions have no simple way to withdraw a certificate issued in error.

### The solution

1. The institution issues a certificate. ChainCert makes the PDF and computes its **hash**.
2. The hash, the issuer, the dates and a pointer (CID) to the metadata are written to a **smart contract**.
3. To verify, anyone scans the QR, types the ID or uploads the PDF. ChainCert recomputes the hash and compares it with the one on-chain.
4. If even one character changed, the hash differs and the result is **Tampered**.

> Only the fingerprint goes on the blockchain. Anyone can verify, nobody can quietly edit, and personal data stays off-chain.

---

## Key features

### For issuers (institutions)

- Issue a single certificate, or many at once from a **CSV file**.
- Watch each issuing step live in the UI: ID, PDF, pin, hash, pin metadata, on-chain, save.
- Every certificate gets a **PDF with a QR code** and an on-chain proof panel.
- Set an optional **expiry date**.
- **Revoke** a certificate with a reason. Only the original issuer can revoke it.
- **Gasless issuing:** log in with email and password. No MetaMask and no crypto needed.
- Dashboard with issued certificates and stats.

### For verifiers (employers, universities, anyone)

- Verify by **QR scan**, **certificate ID** or **PDF upload**. No login, no wallet.
- Uploaded PDFs are **hashed in the browser**. The file never leaves the device.
- Clear results: **Valid, Revoked** (with date and reason), **Expired, Tampered, Issuer inactive, Not found**.
- A proof panel shows the contract address, transaction, block, hashes and CID.

### For admins (platform owner)

- Review institution applications and **approve or reject** them.
- Remove issuers.
- **Pause or unpause** the contract in an emergency. Verification still works while paused.
- Configure the LLM provider for the in-app AI Dev Team.

### Security and privacy

- **No personal data on-chain.** The chain holds only hashes, IDs, timestamps and CIDs.
- **Salted metadata** blocks guessing attacks on hashed fields like the holder email.
- **"Minimal" privacy mode:** the holder name is not pinned publicly.
- Issuer private keys are **encrypted at rest** (Fernet) and never sent to the browser.
- Role-based access in the contract (`AccessControl`) and in the API (JWT + role checks).
- Passwords hashed with **bcrypt**. CORS limited to the frontend origin.

### Resilience

- If no blockchain node is running, ChainCert falls back to a **simulated chain** with the same rules. The demo never breaks.
- After a local chain restart, issuers and certificates are **replayed** from MongoDB onto the new chain.

---

## How it works

```mermaid
flowchart LR
  A[Issuer fills form] --> B[Generate ID<br/>CC-YYYY-XXXXXX]
  B --> C[Render PDF + QR<br/>fileHash = keccak256 PDF]
  C --> D[Pin PDF to IPFS]
  D --> E[Build salted metadata<br/>dataHash = keccak256 JSON]
  E --> F[Pin metadata to IPFS]
  F --> G[issue on-chain<br/>ChainCertRegistry]
  G --> H[(Save record<br/>in MongoDB)]
  G -.-> V{Verifier}
  V -->|QR scan / ID| V1[Read on-chain record<br/>fetch metadata by CID<br/>re-hash + verify]
  V -->|PDF upload| V2[Hash in browser<br/>verifyFile]
  V1 --> R[Valid / Revoked / Expired /<br/>Tampered / Issuer inactive / Not found]
  V2 --> R
```

### Issue (`POST /api/v1/certificates`)

1. Generate the ID `CC-YYYY-XXXXXX` and `certId = keccak256(issuerAddress, humanId)`.
2. Render the PDF with its QR code and compute `fileHash = keccak256(pdf bytes)`.
3. Pin the PDF to IPFS.
4. Build salted metadata (schema `chaincert/v1`) and compute `dataHash` over canonical JSON. The holder email is stored only as a salted hash.
5. Pin the metadata to IPFS.
6. Call `issue(certId, dataHash, fileHash, expiresAt, cid)` on-chain, signed by the issuer's wallet. The backend pays the gas.
7. Save the full record in MongoDB and queue an email in the `outbox` collection.

### Verify

1. Look up the certificate by ID (or by file hash for an uploaded PDF).
2. Read the on-chain record by `certId`.
3. Fetch the metadata from IPFS using the on-chain CID and recompute `dataHash`.
4. Call `verify(certId, dataHash)`. For a PDF upload, also call `verifyFile(certId, fileHash)`.
5. Return the result with the proof panel (tx, block, hashes, CID).

For PDF uploads, the browser reads the certificate ID (`CC-YYYY-XXXXXX`) from the PDF text or the file name. If an ID is found, the file hash is compared with the on-chain hash for that ID. If no ID is found and the hash is unknown, the result is "Not found".

### Revoke

1. The issuer picks a certificate and a reason.
2. The backend signs `revoke(certId, reason)` with the issuer key. The contract checks that the caller is the original issuer.
3. The next verification shows **Revoked** with the date and reason.

### Gasless, custodial issuing

- Institutions log in with email and password.
- When an admin approves an issuer, the backend creates an Ethereum wallet for it, keeps the key encrypted and pays gas.
- Each certificate is still signed by the issuer's own on-chain identity.

### Chain modes (`CHAIN_MODE` = `auto` | `evm` | `mock`)

- `auto` uses the Hardhat node if it is reachable and the contract is deployed. Otherwise it falls back to a simulated chain stored in MongoDB.
- The Hardhat node keeps state in memory only. After a restart and redeploy, the backend **replays** issuers and certificates from MongoDB.

### What lives where

| Data | On-chain | IPFS | MongoDB |
|---|:---:|:---:|:---:|
| Certificate ID (hashed), `dataHash`, `fileHash` | Yes | - | Copy |
| Issuer address, issue/expiry/revoke times, status | Yes | - | Copy |
| CID of metadata | Yes | - | Yes |
| Metadata JSON (title, holder name, grade) | No | Yes | Yes |
| PDF file | No | Yes | Yes (local store) |
| Holder email | No (salted hash only) | No | Encrypted |
| Issuer private key | No | No | Encrypted (Fernet) |

Rule of thumb: the chain holds **proof**, IPFS holds **content**, MongoDB holds **everything needed to run the app**.

### IPFS storage

- If `PINATA_JWT` is set, files and metadata are pinned to **IPFS via Pinata**.
- Otherwise ChainCert uses a **local content-addressed store**, so it works fully offline.

---

## Tech stack

| Layer | Tech |
|---|---|
| Smart contract | Solidity 0.8.24 + OpenZeppelin v5 (`AccessControl`, `Pausable`), Hardhat (29 tests, 100% coverage) |
| Backend | Python 3.12 + **FastAPI**, web3.py, reportlab (PDF), qrcode |
| Database | **MongoDB** (motor, async) |
| Frontend | **React 18 + Vite + Tailwind CSS**, ethers v6 (in-browser hashing), html5-qrcode (QR scanning) |
| Storage | IPFS via Pinata (if `PINATA_JWT` is set), otherwise a local content-addressed store |
| Auth | JWT (HS256) + bcrypt |
| Key encryption | Fernet (`cryptography` library) |
| AI | Any OpenAI-compatible LLM: **NVIDIA NIM** (default), **Ollama**, **vLLM** or custom; switchable in Settings |

---

## Who it's for

| Who | How they use ChainCert |
|---|---|
| **Colleges and universities** | Issue degrees and mark sheets that cannot be forged |
| **Training centres and bootcamps** | Issue course certificates in bulk from a CSV |
| **Company HR teams** | Issue experience letters and internship certificates |
| **Employers and admission teams** | Verify a candidate's certificate in seconds, without calling anyone |
| **Students and employees** | Share a verification link or QR code that proves their certificate is real |

---

## Getting started

### Prerequisites

| Need | Version / note |
|---|---|
| Python | 3.12 |
| Node.js | 20 or newer |
| MongoDB | running on `localhost:27017` |
| Internet | only for the NVIDIA LLM; everything else works offline |

### Configure environment

Copy the template and adjust values if needed:

```bash
cp backend/.env.example backend/.env
```

Main variables (all in `backend/.env`):

| Variable | Purpose |
|---|---|
| `MONGO_URL`, `MONGO_DB` | MongoDB connection (default db `chaincert`) |
| `SECRET_KEY`, `JWT_EXPIRE_MINUTES` | JWT signing and key encryption (change for production) |
| `CHAIN_MODE` | `auto`, `evm` or `mock` |
| `RPC_URL`, `CHAIN_ID`, `DEPLOYMENT_FILE` | Blockchain node and deployed contract info |
| `ADMIN_PRIVATE_KEY`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Platform admin (dev default is Hardhat account #0; never use it on a real network) |
| `PINATA_JWT`, `IPFS_GATEWAY` | Optional IPFS pinning via Pinata |
| `PUBLIC_APP_URL`, `CORS_ORIGINS` | Frontend URL (used in QR codes) and allowed origins |
| `LLM_PROVIDER`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` | AI Dev Team LLM settings |

> Never commit `backend/.env` or a `.key` file. Both are ignored by `.gitignore`.

### One-click start (Windows)

From the project root:

```bat
start.bat              :: Hardhat node + deploy + API + web, seeds demo data
start.bat -Reseed      :: wipe and reseed demo data
start.bat -Mock        :: no blockchain node, use the built-in simulated chain
```

The script checks MongoDB (and tries to start the Windows service), installs dependencies on first run, and opens:

| What | URL |
|---|---|
| Web app | http://localhost:5180 |
| API docs (Swagger) | http://localhost:8020/docs |
| Hardhat node | http://127.0.0.1:8545 |

### Demo logins

| Role | Email | Password |
|---|---|---|
| Super admin | `admin@chaincert.local` | `admin123` |
| Demo issuer | `demo@institute.edu` | `demo123` |

The seed prints demo certificate IDs: 4 valid, 1 revoked and 1 expired.

### Manual start (three terminals)

```bash
# 1. Chain
cd contracts && npm install && npx hardhat node                    # terminal 1
cd contracts && npx hardhat run scripts/deploy.js --network localhost

# 2. API
cd backend && python -m venv .venv && .venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python -m uvicorn app.main:app --port 8020           # terminal 2
.venv\Scripts\python seed.py

# 3. Web
cd frontend && npm install && npm run dev                           # terminal 3
```

### Try it in 2 minutes

1. Log in as the issuer, open **Issue**, fill in the form and click **Issue on blockchain**. The steps appear, then the QR code and tx hash.
2. Open the verify link. It shows **Valid** with the on-chain proof panel.
3. Download the PDF and upload it on `/verify` → *Upload PDF*. The result is **Valid**. Edit the PDF and upload it again: the result is **Tampered**.
4. Revoke the certificate in *Certificates*. The verify page now shows **Revoked** with the reason.
5. Log in as admin: approve institution requests, and pause or unpause the contract.
6. Open **AI Assistant** and ask "What security risks should we review before launch?". Expand the *Team trace* to see who did what.

<details>
<summary><b>Troubleshooting</b></summary>

| Symptom | Fix |
|---|---|
| MongoDB not reachable | Start the MongoDB service or run `mongod`; check port 27017 |
| "Port already in use" (5180, 8020, 8545) | Find the process with `netstat -ano` and stop it, or close old ChainCert windows |
| Badge shows simulated chain but you wanted EVM | Start the Hardhat node, run deploy, restart the API |
| Old certificates "not found" after restarting Hardhat | Redeploy, then restart the API; replay restores data from MongoDB |
| Frontend shows "Cannot reach the server" | Check the API window and port 8020 |
| AI replies with a key error | Save a key in Settings, set `LLM_API_KEY`, or use the `.key` file |
| Seed data missing | Run `start.bat -Reseed` |
| QR opens the wrong host on a phone | Set `PUBLIC_APP_URL` to your PC's LAN address in `backend/.env` and restart |

</details>

---

## Project structure

```
contracts/   Hardhat project: ChainCertRegistry.sol, tests, deploy script
shared/      deployments/31337.json (address + ABI written by deploy)
backend/     FastAPI app
  app/routers/    auth, issuers, admin, certificates, verify, public, ipfs, stats,
                  health, assistant, llm_settings
  app/services/   chain (evm + mock), issuance, verification, pdf, hashing, ipfs, crypto
  app/ai/         llm client, knowledge (doc retrieval), agents, memory, orchestrator
  seed.py         demo data (admin, issuer, sample certificates)
frontend/    React + Tailwind (pages: Landing, Verify, Result, Issuers, Apply, Login,
             issuer Dashboard/Issue/Bulk/Certificates, Admin, AI Assistant, Settings)
docs/        project overview, build journey, how to run and demo, media
start.ps1 / start.bat   one-click launcher (-Mock, -Reseed)
SPEC.md      implementation spec
"ChainCert — Complete Project Document.md"   product spec
```

---

## Smart contract

`contracts/contracts/ChainCertRegistry.sol` (Solidity 0.8.24, OpenZeppelin v5 `AccessControl` + `Pausable`).

| Function | Who can call | What it does |
|---|---|---|
| `addIssuer(account, name, metaCid)` | Admin | Register an institution and grant `ISSUER_ROLE` |
| `removeIssuer(account)` | Admin | Deactivate an issuer |
| `issue(certId, dataHash, fileHash, expiresAt, cid)` | Issuer | Record a certificate (blocked while paused) |
| `revoke(certId, reason)` | Original issuer | Revoke with a reason (blocked while paused) |
| `getCertificate(certId)` | Anyone | Read the on-chain record |
| `verify(certId, dataHash)` | Anyone | Check metadata hash and status |
| `verifyFile(certId, fileHash)` | Anyone | Check PDF hash and status |
| `pause()` / `unpause()` | Pauser | Emergency stop for issue and revoke |

- **Roles:** `DEFAULT_ADMIN_ROLE`, `PAUSER_ROLE`, `ISSUER_ROLE`.
- **Status values:** `NotFound`, `Valid`, `Revoked`, `Expired`, `Mismatch` (shown as Tampered), `IssuerInactive`.
- **Events:** `IssuerAdded`, `IssuerRemoved`, `CertificateIssued`, `CertificateRevoked`.
- **Custom errors:** `AlreadyExists`, `NotFound`, `NotOriginalIssuer`, `AlreadyRevoked`, `InvalidInput`.
- **Gas (local):** issue ≈ 154k, revoke ≈ 51k, addIssuer ≈ 113k, deploy ≈ 1.33M.
- **Testnet:** Polygon Amoy is configured in `hardhat.config.js` when `AMOY_RPC_URL` and `DEPLOYER_KEY` are set. Set `RPC_URL` / `CHAIN_ID` in `backend/.env` to point the backend at it.

---

## API overview

Base path `/api/v1`. The full list is in Swagger at http://localhost:8020/docs.

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/login` | JWT login |
| POST | `/issuers/requests` | Institution applies |
| POST | `/admin/requests/{id}/approve` | Admin approves (creates wallet + `addIssuer` tx) |
| POST | `/certificates` | Issue a certificate |
| POST | `/certificates/bulk` | Bulk issue from CSV |
| POST | `/certificates/{id}/revoke` | Revoke with a reason |
| GET | `/verify/{humanId}` | Public verification |
| POST | `/verify/file` | Verify by PDF hash |
| POST | `/assistant/sessions/{id}/messages` | Talk to the AI Dev Team |
| GET/PUT | `/settings/llm` | LLM provider settings |

---

## Testing

```bash
cd contracts
npm test                          # 29 tests
npm run coverage                  # 100% line coverage
set REPORT_GAS=1 && npm test      # gas report (Windows cmd)
```

---

## AI Dev Team

ChainCert includes an in-app **AI Assistant** that knows the whole project.

- A **Senior Developer** agent plans each question and delegates to up to 3 specialists: Smart Contract, Backend, Frontend, Security & Privacy, QA and DevOps.
- Specialists work **in parallel**. Each gets its persona, the relevant parts of the project document (BM25 retrieval) and its own memories.
- The Senior Developer merges their reports into one answer. A **Team trace** shows who did what and how long it took.
- **Memory grows every turn.** Lasting facts (decisions, preferences, TODOs) are stored per agent in MongoDB, deduplicated, and capped at 300 per agent. You can view, add and delete them in *Team & Memory*.
- **Chat memory:** sessions are saved, and a rolling summary is refreshed every 10 messages.
- You can also talk **directly** to one specialist with the mode selector.

**LLM configuration** (`/settings`, admin only):

| Provider | Base URL |
|---|---|
| NVIDIA NIM (default) | `https://integrate.api.nvidia.com/v1`, model `nvidia/nemotron-3-ultra-550b-a55b` |
| Ollama | `http://localhost:11434/v1` (no key needed) |
| vLLM | `http://localhost:8000/v1` |
| Custom | any OpenAI-compatible URL |

Choose a provider, fetch its model list, set temperature and max tokens, click **Test connection**, then **Save**. The API key is looked up in this order: the key saved in Settings (stored encrypted in MongoDB), then the `LLM_API_KEY` env var, then a project-root `.key` file. The key is never sent to the browser.

---

## Roadmap and known limitations

| Today | Planned |
|---|---|
| Bulk CSV issues one transaction per row | Merkle-root batch issuance (one transaction for many certificates) |
| Email is stubbed into a MongoDB `outbox` collection | Real email delivery (SMTP or an email provider) |
| PDFs use standard fonts, so non-Latin names print as `?` | Embed Unicode fonts |
| Runs on a local chain by default (Polygon Amoy is configurable) | Deploy to Amoy, then a mainnet or L2 |
| Custodial keys: the backend signs for issuers | Optional issuer-owned wallets or EIP-712 signed issuance |
| No rate limiting | Rate limits and captcha on public endpoints |
| Admin key is Hardhat account #0 in dev | Multisig, hardware wallet or KMS |
| Canonical JSON is sorted-key compact JSON | A certified RFC 8785 (JCS) library |
| No W3C Verifiable Credentials or soulbound NFTs | Optional W3C VC export, soulbound NFT option, multi-chain support |

More detail in [`docs/`](docs/README.md): project overview, build journey, and how to run and demo.

---

## Author

**Shubham Tade**

- Portfolio: https://www.shubhamtade.in
- LinkedIn: https://www.linkedin.com/in/shubham-tade/
- GitHub: https://github.com/shubhamtade

If ChainCert is useful to you, please give the repo a star.
