# 01 - Project Overview

## 1. What is ChainCert?

ChainCert is a web platform where institutions (colleges, training centres, companies) **issue digital certificates**, and anyone can **verify** them in seconds. The certificate itself is a PDF with a QR code. The PDF's fingerprint (a hash) and the certificate's status are recorded on a **blockchain**, so nobody can quietly edit or fake a certificate.

It also contains an **AI Dev Team**: a Senior Developer AI agent plus six specialist agents that answer questions about the project and remember what was discussed.

## 2. The problem

- Fake degrees and certificates are common. Paper and plain PDFs are easy to edit.
- Verifying today means emailing or calling the institution, which is slow and manual.
- A central "verification website" must be trusted, and if it is hacked or shut down, proofs are lost or altered.

## 3. The solution in plain words

1. The institution creates the certificate. The system makes a PDF and computes its **hash** (a unique fingerprint).
2. The hash, the issuer, dates and a pointer (CID) to the metadata are written to a **smart contract**.
3. To verify, anyone scans the QR, types the ID, or uploads the PDF. The system re-computes the fingerprint and compares it with what the blockchain holds.
4. If one letter of the PDF changed, the fingerprint differs and the result is **Tampered**.

## 4. Users and roles

| Role | Who | What they can do |
|------|-----|------------------|
| Public verifier | Employer, university, anyone | Verify by QR, ID or PDF. No login, no wallet |
| Issuer | Approved institution | Issue single or bulk (CSV) certificates, revoke their own, view dashboard |
| Admin | Platform owner | Approve or reject issuer requests, remove issuers, pause or unpause the contract, manage LLM settings, use AI team |

On-chain roles mirror this: `DEFAULT_ADMIN_ROLE`, `PAUSER_ROLE`, `ISSUER_ROLE`.

## 5. Features

- Single and CSV bulk issuing with live step-by-step progress.
- Certificate PDF with QR code and an on-chain proof panel.
- Verify by QR scan, certificate ID, or PDF upload (hashed in the browser; the file never leaves the device).
- Result states: **Valid, Revoked, Expired, Tampered, Issuer inactive, Not found**.
- Revoke with a reason; only the original issuer can revoke.
- Issuer application and admin approval workflow.
- Privacy mode "minimal" (holder name is not pinned publicly).
- Gasless, custodial issuing: no MetaMask needed.
- Automatic fallback to a simulated chain, and replay of data after a chain restart.
- AI Dev Team with per-agent long-term memory and chat memory.
- Settings page to switch LLM provider (NVIDIA, Ollama, vLLM, custom).

## 6. Tech stack and why

| Layer | Choice | Why |
|-------|--------|-----|
| Smart contract | Solidity 0.8.24 + OpenZeppelin v5 + Hardhat | Industry standard; audited building blocks (AccessControl, Pausable); fast local testing |
| Backend | Python 3.12 + FastAPI | Fast to build, async, automatic Swagger docs, pydantic validation; web3.py talks to the chain |
| Database | MongoDB (motor) | Flexible documents for certificates and AI memory; no migrations; async driver |
| Frontend | React 18 + Vite + Tailwind | Fast dev server, component reuse, quick consistent styling |
| In-browser hashing | ethers v6 `keccak256` | Same hash function as the chain; file stays private |
| QR | `qrcode` (generate), `html5-qrcode` (scan) | Simple, works in the browser |
| PDF | reportlab | Pure-Python PDF generation |
| Storage | IPFS via Pinata, or local content-addressed store | Decentralised-style storage with an offline fallback |
| LLM | NVIDIA NIM by default, OpenAI-compatible | One client works with NIM, Ollama, vLLM |
| Auth | JWT (HS256) + bcrypt | Stateless, simple |
| Key encryption | Fernet (cryptography library) | Authenticated symmetric encryption for issuer keys |

The product spec originally suggested Node + PostgreSQL. We deliberately used FastAPI + MongoDB (see the journey document).

## 7. Architecture

```mermaid
flowchart LR
  subgraph Browser
    FE[React app :5180]
  end
  subgraph Backend[FastAPI :8020]
    R[Routers]
    S[Services: issuance, verification, pdf, hashing, ipfs, crypto]
    CH[Chain service: EvmChain or MockChain]
    AI[AI: orchestrator, agents, memory, llm]
  end
  DB[(MongoDB)]
  HH[Hardhat node :8545\nChainCertRegistry]
  IPFS[(IPFS: Pinata or local store)]
  LLM[LLM: NVIDIA NIM / Ollama / vLLM]
  FE -->|/api/v1 via proxy| R
  R --> S
  S --> CH
  S --> IPFS
  S --> DB
  CH -->|web3.py| HH
  CH -.fallback.-> DB
  R --> AI
  AI --> LLM
  AI --> DB
```

ASCII view of the same idea:

```
Browser (React)  ->  FastAPI  ->  Chain service  ->  Hardhat node (contract)
                        |              \-> (fallback) simulated chain in MongoDB
                        |->  MongoDB (users, certificates, memories...)
                        |->  IPFS (PDF + metadata JSON)
                        \->  LLM provider (AI team)
```

## 8. Data flows

### Issue
1. Issuer logs in (JWT). Backend decrypts that issuer's private key.
2. Generate human ID `CC-YYYY-XXXXXX`; compute `certId = keccak256(issuerAddress, humanId)`.
3. Render PDF with QR; compute `fileHash = keccak256(pdf bytes)`.
4. Pin PDF to IPFS (gets a CID).
5. Build metadata JSON (schema `chaincert/v1`, random salt, holder email stored only as salted hash); compute `dataHash = keccak256(canonical JSON)`.
6. Pin metadata to IPFS.
7. Call `issue(certId, dataHash, fileHash, expiresAt, cid)` on the contract, signed by the issuer wallet; the backend pays the gas.
8. Save the full record in MongoDB; queue an email in the `outbox` collection.

### Verify
1. Look up the certificate by ID (or by file hash for uploaded PDFs).
2. Read the on-chain record by `certId`.
3. Fetch metadata from IPFS using the on-chain CID, re-compute `dataHash`.
4. Call the contract `verify(certId, dataHash)`; for a PDF upload also `verifyFile(certId, fileHash)`.
5. Map status to a result and return it with the proof panel (tx, block, hashes, CID).

### Revoke
1. Issuer picks a certificate and a reason (1 to 5).
2. Backend signs `revoke(certId, reason)` with the issuer key. The contract checks the caller is the original issuer.
3. Mongo is updated; the next verification shows **Revoked** with date and reason.

## 9. What lives where

| Data | On-chain | IPFS | MongoDB |
|------|:--------:|:----:|:-------:|
| Certificate ID (hashed), dataHash, fileHash | Yes | - | Yes (copy) |
| Issuer address, issue/expiry/revoke times, status | Yes | - | Yes (copy) |
| CID of metadata | Yes | - | Yes |
| Metadata JSON (title, holder name, grade) | No | Yes | Yes |
| PDF file | No | Yes | Yes (local store) |
| Holder email | No (only salted hash in metadata) | No | Encrypted |
| Issuer private key | No | No | Encrypted (Fernet) |
| Users, passwords | No | No | bcrypt hash |
| AI memories, chats, LLM settings | No | No | Yes |

Rule of thumb: the chain holds **proof**, IPFS holds **content**, Mongo holds **everything needed to run the app** and is the source for replaying the chain.

## 10. Security and privacy design

- **No personal data on-chain.** Only hashes, IDs, timestamps, CID.
- **Salt** in metadata blocks guessing attacks on the hashed email.
- **Minimal privacy mode**: holder name not pinned publicly; PDF pinned locally only.
- **Keys**: issuer private keys are encrypted at rest (Fernet derived from `SECRET_KEY`); never sent to the browser. LLM API key is also stored encrypted and never returned to the browser.
- **Access control** in the contract (roles) and in the API (JWT and role checks).
- **Emergency stop**: `pause()` blocks issue and revoke; verification still works while paused.
- **Passwords**: bcrypt. **CORS** limited to the frontend origin.
- **Browser hashing** keeps uploaded PDFs private.

## 11. Limitations and future roadmap

| Limitation today | Planned improvement |
|------------------|---------------------|
| Runs on a local chain; not on a public testnet by default (Polygon Amoy is configurable) | Deploy to Amoy, then a mainnet or L2 |
| Custodial keys: backend can sign for issuers | Optional issuer-owned wallet or EIP-712 signed issuance |
| Bulk CSV issues one transaction per row | Merkle-root batch issuing |
| Email is stubbed into an `outbox` collection | Real SMTP or email provider |
| PDFs use standard fonts; non-Latin names print as `?` | Embed Unicode fonts |
| No rate limiting implemented | Add rate limits and captcha on public endpoints |
| Admin key is Hardhat account 0 in dev | Multisig / hardware wallet / KMS |
| `SECRET_KEY` default is for dev only | Secrets manager in production |
| Canonical JSON is sorted-key compact JSON (close to, but not a full, RFC 8785 implementation) | Use a certified JCS library |
| Soulbound/NFT, DID and verifiable credentials not implemented | Optional W3C VC export |
