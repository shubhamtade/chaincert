# ChainCert — Build Spec (single source of truth for all builders)

The product spec is `ChainCert — Complete Project Document.md`. This file fixes the concrete
implementation choices so independently-built parts fit together. **Do not deviate from names,
paths, ports or response shapes here.** If something is unspecified, choose the simplest thing.

## Stack & deviations from the product doc (intentional)
- Backend: **Python 3.12 + FastAPI** (not Node). DB: **MongoDB** via `motor` (not Postgres/Prisma).
- Frontend: **React 18 + Vite + JavaScript (JSX) + Tailwind CSS v3**, react-router-dom v6, axios,
  lucide-react, ethers v6 (only for browser keccak256 of PDF), html5-qrcode, react-markdown.
- Contracts: **Hardhat 2.x (JS config) + OpenZeppelin v5**, Solidity 0.8.24, local node chainId 31337.
- **Custodial / gasless issuing** (doc Phase 2 idea): issuers log in with email+password; the backend
  generates an Ethereum wallet per issuer, encrypts its private key (Fernet) in Mongo, and signs txs.
  No MetaMask needed. Admin key = Hardhat account #0.
- **Chain modes** (`CHAIN_MODE` env: `auto` | `evm` | `mock`, default `auto`): `evm` talks to the
  Hardhat node via web3.py; `mock` is a Python re-implementation of `ChainCertRegistry` semantics
  persisted in Mongo (fake tx hashes/blocks). `auto` = evm if RPC reachable AND deployment file exists
  AND contract code exists at address, else mock. UI shows a badge with the mode.
- **IPFS**: Pinata if `PINATA_JWT` set, else **local content-addressed store** (Mongo collection
  `ipfs_objects`, CID = `"bafk" + sha256hex[:52]`-style pseudo CID). Served through `GET /api/v1/ipfs/{cid}`.
- Email delivery is stubbed into a Mongo `outbox` collection.

## Ports / URLs
- MongoDB `mongodb://localhost:27017`, database `chaincert`
- Hardhat node `http://127.0.0.1:8545`
- Backend `http://localhost:8020` (API prefix `/api/v1`). (8000 is left free for vLLM.)
- Frontend `http://localhost:5180`; Vite dev proxy `/api` -> `http://localhost:8020`.
- `PUBLIC_APP_URL` (default `http://localhost:5180`) used in QR codes: `{PUBLIC_APP_URL}/verify/{humanId}?c={chainId}`

## Repo layout
```
Chain Cert/
  ChainCert — Complete Project Document.md   (product spec, also the AI knowledge base)
  .key                                       (NVIDIA API key, raw text; NEVER print/log it)
  SPEC.md  README.md  start.ps1  start.bat
  contracts/      hardhat project
    contracts/ChainCertRegistry.sol          (exactly the doc's MVP contract)
    test/ChainCertRegistry.test.js
    scripts/deploy.js                        -> writes ../shared/deployments/31337.json
    hardhat.config.js  package.json
  shared/deployments/31337.json              {"chainId":31337,"address":"0x..","abi":[...],"deployBlock":N,"deployedAt":"iso"}
  backend/
    requirements.txt  .env.example  .env  seed.py
    app/main.py  app/config.py  app/db.py  app/deps.py  app/security.py
    app/routers/{auth,issuers,admin,certificates,verify,public,ipfs,stats,health}.py   (core builder)
    app/services/{chain,ipfs,pdf,hashing,crypto,ids}.py                               (core builder)
    app/ai/{llm,knowledge,agents,memory,orchestrator}.py                              (AI builder)
    app/routers/{assistant,llm_settings}.py                                           (AI builder)
  frontend/  vite project
```

## Backend shared contracts (core builder writes these; AI builder imports them)
- `app/config.py`: `settings = Settings()` (pydantic-settings, reads `backend/.env`). Fields:
  `MONGO_URL, MONGO_DB="chaincert", SECRET_KEY, JWT_EXPIRE_MINUTES=720, CHAIN_MODE="auto",
  RPC_URL="http://127.0.0.1:8545", CHAIN_ID=31337, DEPLOYMENT_FILE (default ../shared/deployments/31337.json resolved from backend dir),
  ADMIN_PRIVATE_KEY (default hardhat #0 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80),
  ADMIN_EMAIL="admin@chaincert.local", ADMIN_PASSWORD="admin123", PINATA_JWT="", IPFS_GATEWAY="https://gateway.pinata.cloud/ipfs",
  PUBLIC_APP_URL="http://localhost:5180", CORS_ORIGINS="http://localhost:5180",
  LLM_PROVIDER="nvidia", LLM_BASE_URL="https://integrate.api.nvidia.com/v1", LLM_MODEL="nvidia/nemotron-3-ultra-550b-a55b",
  LLM_API_KEY="", LLM_KEY_FILE (default ../.key resolved from backend dir), PROJECT_DOC_PATH (default ../ChainCert — Complete Project Document.md)`.
- `app/db.py`: `get_db() -> AsyncIOMotorDatabase` (module-level client), `async def init_indexes()`.
- `app/deps.py`: `async def get_current_user(...) -> dict` (Mongo user doc with `id` str, `email`, `name`, `role`,
  `issuer_address`), `def require_role(*roles)` returning a dependency, `get_optional_user`.
- `app/services/crypto.py`: `encrypt_str(s)->str`, `decrypt_str(s)->str` (Fernet key derived from SECRET_KEY via sha256/base64).
- `app/main.py` includes routers: auth, issuers, admin, certificates, verify, public, ipfs, stats, health,
  **assistant, llm_settings** (all under `/api/v1`). Startup: init indexes, ensure admin user, init chain service, `await ai.memory.init()` if present.
  Wrap the import of AI routers in try/except so core runs even if AI files are broken (log the error).
- Auth: JWT HS256 (PyJWT), bcrypt hashes. Header `Authorization: Bearer <token>`.
- All JSON responses use snake_case. Mongo `_id` never leaks; expose `id` (str).
- Errors: `HTTPException(status, detail="human readable")`.

## Mongo collections
`users` {email unique, name, password_hash, role: "admin"|"issuer", issuer_address?, created_at}
`issuers` {address unique, name, website, logo_url, active, added_at, added_tx, removed_at?, enc_private_key, user_id}
`issuer_requests` {org_name, contact_name, email, website, note, password_hash, status pending|approved|rejected, created_at, reviewed_at}
`certificates` {cert_id (0x bytes32 hex), human_id unique, issuer_address, chain_id, chain_mode, contract_address, data_hash, file_hash, cid, pdf_cid,
  holder_name, holder_email_enc, holder_email_hash, title, cred_type, grade, hours, description, issued_on (YYYY-MM-DD), expires_on|null,
  expires_at (unix|0), issued_at (unix), revoked_at|null, revoke_reason|null, revoke_note, revoke_note_cid, tx_hash, block_number, revoke_tx, privacy_mode, created_at}
`verifications` {cert_id, human_id, method qr|id|pdf, result, created_at}
`ipfs_objects` {cid unique, content_type, data (bytes), size, created_at}
`outbox` {to, subject, body, created_at}
`mock_chain` (mock mode only), `sync_state` {key, contract_address, chain_id}
AI: `llm_settings` {_id:"active", provider, base_url, model, api_key_enc, temperature, max_tokens, updated_at}
`agent_memories` {agent_id, text, kind: fact|decision|preference|todo, importance 1-5, hits, source_session, created_at, updated_at}
`chat_sessions` {user_id, title, summary, message_count, created_at, updated_at}
`chat_messages` {session_id, role user|assistant, content, agent_id, trace?, created_at}

## Certificate pipeline (POST /certificates) — order matters (doc §7)
1. human_id = `CC-{YEAR}-{6 chars from base32 alphabet A-Z2-7}` via `secrets`; retry if exists.
2. cert_id = `Web3.solidity_keccak(['address','string'], [issuer_address, human_id]).hex()` (0x-prefixed).
3. Render PDF (reportlab, A4 landscape) with QR (qrcode, ECC M) -> `file_hash = keccak(pdf_bytes)` 0x hex.
   PDF Info metadata: Title, Author=issuer name, Subject=human_id, Keywords="chaincert". Disable PDF invariant randomness is NOT needed; we hash the exact bytes we store.
4. Pin PDF (public mode) -> pdf_cid.
5. Metadata JSON (schema chaincert/v1 per doc §6) incl. `fileHash`, `pdfCid`, `salt` (32 random bytes hex), holder.emailHash = keccak(salt+email lower).
   Privacy `minimal`: holder name omitted from pinned JSON?  -> NO, keep simple: v1 supports `public` only plus a `minimal` flag that omits holder.name and stores it only in Mongo (dataHash still computed over the FULL object; verify result then reports "hash verified with private record").
   Simplest acceptable: implement `public` fully; `minimal` optional.
6. data_hash = keccak(utf8(canonical_json(meta))) where canonical_json = `json.dumps(obj, sort_keys=True, separators=(",",":"), ensure_ascii=False)` (RFC8785-compatible for our int/str/null data).
7. Pin metadata -> cid. 8. chain.issue(issuer_key, cert_id, data_hash, file_hash, expires_at, cid). 9. Save record. 10. outbox email.
Verification by ID: lookup human_id -> cert_id; `chain.get_certificate`; fetch metadata by on-chain cid; recompute hash;
`chain.verify(cert_id, recomputed_hash)`.

Status ints (contract enum): 0 NotFound, 1 Valid, 2 Revoked, 3 Expired, 4 Mismatch, 5 IssuerInactive.
API status strings: `not_found | valid | revoked | expired | tampered | issuer_inactive`.
Revoke reasons: 1 "Issued in error", 2 "Withdrawn", 3 "Superseded", 4 "Fraud", 5 "Other".

## Chain service (`app/services/chain.py`) — `get_chain()` returns singleton with:
`mode` ("evm"|"mock"), `chain_id`, `contract_address`, `async info()`, `add_issuer(address,name,meta_cid)->{"tx_hash","block_number"}`,
`remove_issuer(address)`, `fund(address)` (evm: send 10 ETH from admin; mock: noop), `issue(private_key, cert_id, data_hash, file_hash, expires_at, cid)`,
`revoke(private_key, cert_id, reason)`, `get_certificate(cert_id)->dict|None` (keys: data_hash,file_hash,issuer,issued_at,expires_at,revoked_at,revoke_reason,cid),
`verify(cert_id,data_hash)->int`, `verify_file(cert_id,file_hash)->int`, `is_issuer(address)->bool`, `issuer_active(address)`, `paused()`, `pause()`, `unpause()`,
`advance_time(seconds)` (evm: evm_increaseTime+evm_mine; mock: offset). Sync web3 calls run in `asyncio.to_thread`.
Custom error reverts are mapped to friendly messages (AlreadyExists, NotFound, NotOriginalIssuer, AlreadyRevoked, InvalidInput, EnforcedPause, AccessControlUnauthorizedAccount).
**Replay on redeploy**: Hardhat node is in-memory. On startup in evm mode, if `sync_state.contract_address` != current deployment address and Mongo has issuers/certs, replay: add_issuer+fund for active issuers, re-issue every cert with stored hashes (if expires_at already passed, issue with expires_at=now_chain+5 and after replay advance_time(10)), re-apply revocations, update tx_hash/block_number, then save sync_state. Log a summary.

## REST API (`/api/v1`) — exact shapes
Auth
- `POST /auth/login` {email,password} -> `{access_token, token_type:"bearer", user:{id,email,name,role,issuer_address}}`
- `GET /auth/me` -> user object (same shape as above `user`)
Public issuers / apply
- `GET /issuers` -> `[{address,name,website,logo_url,active,added_at,certificate_count}]` (active only)
- `GET /issuers/{address}` -> same object
- `POST /issuers/requests` {org_name,contact_name,email,website,note,password} -> `{id,status:"pending"}`
Admin (role admin)
- `GET /admin/requests?status=pending` -> `[{id,org_name,contact_name,email,website,note,status,created_at}]`
- `POST /admin/requests/{id}/approve` -> `{issuer:{...}, tx_hash}` (creates user role issuer + wallet, funds, addIssuer)
- `POST /admin/requests/{id}/reject` -> `{ok:true}`
- `GET /admin/issuers` -> all issuers incl. inactive (same object as /issuers + `user_email`)
- `POST /admin/issuers/{address}/remove` -> `{tx_hash}`
- `POST /admin/pause` / `POST /admin/unpause` -> `{paused:bool, tx_hash}`
- `GET /admin/contract` -> `{mode, chain_id, contract_address, rpc_url, connected, block_number, paused, total_issued, admin_address}`
Certificates (role issuer)
- `POST /certificates` {holder_name, holder_email, title, cred_type, grade, hours:int|null, description, issued_on:"YYYY-MM-DD", expires_on:"YYYY-MM-DD"|null, privacy_mode:"public"}
  -> Certificate object (below) + `steps:[{name,status,detail}]` (Generate ID, Render PDF, Pin PDF, Hash metadata, Pin metadata, On-chain issue, Save)
- `POST /certificates/bulk` multipart `file` (CSV columns: holder_name,holder_email,title,cred_type,grade,hours,description,issued_on,expires_on) -> `{issued:[Certificate], errors:[{row,error}]}`
- `GET /certificates/bulk/template` -> CSV file
- `GET /certificates?q=&status=&page=1&page_size=20` -> `{items:[Certificate], total, page, page_size}` (status = computed live status string)
- `GET /certificates/{human_id}` -> Certificate + `verification_count`, `metadata`
- `POST /certificates/{human_id}/revoke` {reason:int 1-5, note:str} -> Certificate
- `POST /certificates/{human_id}/email` -> `{ok:true}`
- `GET /issuer/stats` -> `{issued, revoked, expired, verifications_month, recent:[Certificate x5]}`
Certificate object: `{id,human_id,cert_id,issuer_address,issuer_name,holder_name,holder_email,title,cred_type,grade,hours,description,issued_on,expires_on,
  status,revoked_at,revoke_reason,revoke_reason_text,revoke_note,data_hash,file_hash,cid,pdf_cid,tx_hash,block_number,chain_id,chain_mode,contract_address,
  verify_url,pdf_url,created_at}` (`pdf_url` = `/api/v1/certificates/{human_id}/pdf`)
Public
- `GET /certificates/{human_id}/pdf` -> application/pdf (public, no auth; served from IPFS store by pdf_cid)
- `GET /public/lookup/{human_id}` -> `{human_id,cert_id,issuer_address,chain_id,cid,contract_address}`
- `GET /verify/{human_id}?method=id|qr` -> VerifyResult
- `POST /verify/file` {file_hash:"0x..", human_id?:str} -> VerifyResult (method pdf; if human_id missing look up by file_hash; if none found -> not_found)
- `GET /ipfs/{cid}` -> raw content with content-type
- `GET /stats` -> `{issued, verified, revoked, issuers}`
- `GET /health` -> `{api:"ok", db:bool, chain:{mode,connected,chain_id,contract_address}, ipfs:"pinata"|"local", llm:{provider,model}}`
VerifyResult:
`{status, status_label, message, human_id, cert_id, method, checked_at,
  certificate:{holder_name,title,cred_type,grade,hours,description,issued_on,expires_on}|null,
  issuer:{address,name,website,active}|null,
  revocation:{revoked_at, reason, reason_text, note}|null,
  proof:{chain_mode,chain_id,contract_address,tx_hash,block_number,data_hash_onchain,data_hash_computed,file_hash_onchain,file_hash_uploaded,cid,ipfs_url,issued_at,expires_at}|null,
  pdf_url|null}`

## AI Assistant (AI builder) — "Senior Developer + specialist sub-agents with growing memory"
- All LLM providers are OpenAI-compatible `POST {base_url}/chat/completions` (httpx async, timeout 180s, non-streaming).
  Presets: `nvidia` (https://integrate.api.nvidia.com/v1, model nvidia/nemotron-3-ultra-550b-a55b, needs key),
  `ollama` (http://localhost:11434/v1, model llama3.1, no key), `vllm` (http://localhost:8000/v1, model "" user sets, optional key),
  `custom` (any OpenAI-compatible).
- API key resolution order: DB `llm_settings.api_key_enc` (decrypted) -> env `LLM_API_KEY` -> contents of `LLM_KEY_FILE` (`../.key`, stripped).
  Never return or log the key; GET returns `api_key_set:bool` and `api_key_source:"db"|"env"|"file"|"none"`.
- Agents (`id`: name — focus):
  `senior`: Senior Developer / Tech Lead — understands the whole project, plans, delegates, synthesizes.
  `contracts`: Smart Contract Specialist — Solidity, Hardhat, gas, on-chain design (doc §5, §11).
  `backend`: Backend Specialist — FastAPI, MongoDB, APIs, IPFS, indexer (doc §8, §6).
  `frontend`: Frontend Specialist — React, Tailwind, UX of verify/issue (doc §9).
  `security`: Security & Privacy Specialist (doc §11, §6 privacy).
  `qa`: QA & Testing Specialist (doc §11 testing plan).
  `devops`: DevOps & Deployment Specialist (doc §10, §12).
- Knowledge: chunk the project doc by `##`/`###` headings; keyword (BM25-lite) retrieval top-k; each agent also has preferred sections.
  Also include a short auto-generated "live project status" (counts from Mongo, chain mode) in senior's context.
- Orchestration for a user message (mode `auto`): (1) senior planner call -> strict JSON `{"delegate":[{"agent":"contracts","task":"..."}]}` (0–3 agents; robust parse, fallback none);
  (2) specialists run concurrently (asyncio.gather) with: persona + retrieved doc chunks + their top memories + task + short chat context;
  (3) senior final answer with: persona + retrieved chunks + senior memories + session summary + last 12 messages + specialist reports. Markdown output.
  Mode = a specific agent id -> talk directly to that agent only (still memory + knowledge).
- Memory growth (every turn, as FastAPI BackgroundTask): one LLM call extracts durable notes as JSON
  `{"senior":[{"text","kind","importance"}], "<agent>":[...]}` for agents involved (decisions, user preferences, project facts, todos — not chit-chat).
  Dedupe vs existing memories (difflib ratio >= 0.82 -> bump `hits`, update `updated_at`, keep longer text). Cap 300/agent (drop lowest importance+oldest).
  Retrieval: score = keyword overlap with query + 0.3*importance + recency bonus; top 12.
- Chat memory: all messages stored; every 10 messages regenerate `chat_sessions.summary` (LLM call) and include it in context; first user message sets session title (first 60 chars).
- API (any logged-in user; settings require admin):
  `GET /assistant/agents` -> `[{id,name,title,description,color,memory_count}]`
  `GET /assistant/sessions` -> `[{id,title,summary,message_count,created_at,updated_at}]` (current user's)
  `POST /assistant/sessions` {title?} -> session; `DELETE /assistant/sessions/{id}`; `GET /assistant/sessions/{id}` -> `{session, messages:[{id,role,content,agent_id,trace,created_at}]}`
  `POST /assistant/sessions/{id}/messages` {content, mode:"auto"|agent_id} -> `{user_message, assistant_message}` where assistant_message.trace = `[{agent_id, agent_name, task, output, ms}]`
  `GET /assistant/agents/{agent_id}/memories` -> `[{id,agent_id,text,kind,importance,hits,created_at,updated_at}]`
  `POST /assistant/agents/{agent_id}/memories` {text,kind,importance} ; `DELETE /assistant/memories/{id}`
  `GET /settings/llm` -> `{provider,base_url,model,temperature,max_tokens,api_key_set,api_key_source,presets:{nvidia:{base_url,model,needs_key},ollama:{...},vllm:{...},custom:{...}}}`
  `PUT /settings/llm` {provider,base_url,model,temperature,max_tokens,api_key?:str (empty string = keep; "__clear__" = remove)} -> same as GET
  `POST /settings/llm/test` {optional same fields to test unsaved} -> `{ok, latency_ms, reply|error}`
  `GET /settings/llm/models?provider=&base_url=` -> `{models:[str]}` (GET {base_url}/models; ollama fallback /api/tags)
  LLM errors -> HTTP 502 with readable detail (e.g. "LLM request failed: 401 Unauthorized — check API key in Settings").

## Seed (`backend/seed.py`, idempotent; `python seed.py --reset` wipes app collections)
Admin user; demo issuer "Demo Institute of Technology" (demo@institute.edu / demo123) approved+on-chain;
6 certificates: 4 valid, 1 revoked (reason 2), 1 expired (expires shortly, then `advance_time`). Prints human IDs.

## Frontend routes
`/` Landing · `/verify` (tabs: Scan QR, Enter ID, Upload PDF) · `/verify/:id` Result · `/issuers` · `/apply` · `/login`
`/app` Dashboard · `/app/issue` · `/app/bulk` · `/app/certificates` · `/app/certificates/:id` (issuer)
`/admin` (admin) · `/assistant` (logged-in) · `/settings` (admin: LLM provider settings)
Token stored in localStorage `cc_token`. Axios baseURL `/api/v1`.
