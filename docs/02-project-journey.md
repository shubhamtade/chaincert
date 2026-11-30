# 02 - Project Journey

The story of how ChainCert went from an idea document to a working system. Use it to answer "how did you build this?" in your presentation or viva.

## Timeline at a glance

```mermaid
flowchart TD
  A[Product spec document] --> B[Adapt the stack]
  B --> C[Write SPEC.md: the contract between parts]
  C --> D[Parallel build: lead + specialists]
  D --> D1[Contracts + tests]
  D --> D2[Backend core]
  D --> D3[AI backend]
  D --> D4[Frontend]
  D1 --> E[Integration]
  D2 --> E
  D3 --> E
  D4 --> E
  E --> F[Fixes: model retired, port clash]
  F --> G[Browser testing]
  G --> H[UI polish]
  H --> I[Documentation]
```

## Step 1 - Starting from the product spec

I began with "ChainCert - Complete Project Document", a full product spec: problem, features, contract design, hashing rules, flows, API, UI pages, security and testing plan. It became the **single source of truth** for what to build. It is also reused later as the knowledge base of the AI Dev Team.

## Step 2 - Adapting the stack (and why)

| Spec said | I used | Reason |
|-----------|--------|--------|
| Node.js backend | Python FastAPI | Faster for me to build and test, great automatic API docs, strong async, and web3.py is mature |
| PostgreSQL + Prisma | MongoDB + motor | Certificates and AI memories are document-shaped; no migrations; quick iteration. Chain is the real source of truth for proof, so strict relational integrity matters less |
| User wallet (MetaMask) | Custodial gasless issuing | Institutions are not crypto users. Email login is far easier; the backend creates and encrypts a wallet per issuer and pays gas |
| Public testnet | Local Hardhat node plus mock fallback | Works offline, free, instant blocks; demo never breaks |

The contract design itself was kept exactly as in the spec.

## Step 3 - Writing SPEC.md

Before any code, I wrote `SPEC.md`, an implementation spec that fixed the names, paths, ports, environment variables, response shapes and status codes. This was a **contract between parts**: contract builder, backend builder, AI builder and frontend builder could work separately and still fit together. Example: status numbers 0..5 on-chain map to strings like `valid`, `tampered`; every part used the same mapping.

## Step 4 - Parallel build: senior lead and specialists

I used a "senior lead + specialist" workflow: one lead keeps the whole picture and reviews, while specialists each own one area:

- **Contracts**: `ChainCertRegistry.sol`, Hardhat tests, deploy script writing `shared/deployments/31337.json`.
- **Backend core**: FastAPI app, auth, issuers, certificates, verification, PDF, IPFS, chain service.
- **AI backend**: LLM client, knowledge retrieval, agents, memory, orchestrator, assistant routes.
- **Frontend**: all pages, API client, in-browser hashing, QR scanner.

Because SPEC.md fixed the interfaces, integration was mostly plugging parts together.

## Step 5 - Smart contract with tests and coverage

The contract stores only hashes and status, uses OpenZeppelin `AccessControl` and `Pausable`, custom errors, and events. I wrote 29 tests covering roles, issue, revoke, verify (all statuses), pause, and edge cases (duplicate id, past expiry, wrong revoker, paused state). Result: **29 passing, 100% line coverage**. Gas: issue about 154k, revoke about 51k, addIssuer about 113k, deploy 1.33M.

## Step 6 - Backend chain abstraction, replay and pipeline

- A **chain abstraction** with two implementations: `EvmChain` (real node via web3.py) and `MockChain` (Python re-implementation of the contract rules, stored in MongoDB). `CHAIN_MODE=auto` picks EVM if the node, deployment file and contract code all exist, else mock.
- **Replay**: the Hardhat node keeps state only in memory. After a restart and redeploy, the backend compares its stored sync state with the chain and **replays issuers, certificates and revocations** from MongoDB so old certificates verify again.
- **Issue pipeline**: 7 ordered steps (ID, PDF, pin PDF, hash metadata, pin metadata, on-chain, save), each reported to the UI with timing.

## Step 7 - The AI Dev Team

Added a Senior Developer agent plus six specialists (contracts, backend, frontend, security, QA, devops). Features: planner that delegates to up to 3 specialists in parallel, BM25 retrieval over the project document, per-agent memory in MongoDB (extracted after each reply, de-duplicated, capped at 300 per agent), and chat sessions with a rolling summary every 10 messages. A Settings page lets the admin switch LLM provider.

## Step 8 - Challenges and how they were solved

| Challenge | What happened | Solution |
|-----------|---------------|----------|
| Planned NVIDIA model retired | The first choice (`llama-3.3-70b`) returned HTTP 410 (gone) | Switched default to `nvidia/nemotron-3-ultra-550b-a55b`; made model/provider editable in Settings with a "Test connection" button and a model list fetch |
| Port conflict | Another local app already used the default ports | Moved to frontend 5180 and backend 8020 (8000 left free for vLLM) and updated proxy, CORS, QR URLs |
| Hardhat node loses state on restart | Old certificates became "not found" | Replay logic in `sync_chain` re-issues everything from MongoDB, and rewrites tx hashes/blocks |
| Expired certificates during replay | Re-issuing a past-expiry cert reverts (contract rejects past expiry) | Replay temporarily uses a near-future expiry, then advances chain time, keeping the original value in Mongo |
| Demo must never break | Node might not be running | Mock chain fallback with identical rules |
| Users have no wallets | MetaMask is a barrier | Custodial wallets, Fernet-encrypted keys, backend pays gas |
| LLM models that emit reasoning text | Output could include think tags | `strip_think` cleans responses |
| Planner may return bad JSON | LLMs are unreliable | Tolerant JSON extraction, fall back to answering directly |
| PDF upload privacy | Sending files to a server leaks data | Hash PDF in the browser; send only the hash |
| Senior Dev answered alone | During browser testing the planner delegated to nobody, even for a security question | Planner prompt now requires 1-3 relevant specialists for any substantive project question |
| Agents invented code details | The answer mentioned things like a `ReentrancyGuard` that does not exist | Added an auto-generated **codebase map** (real files + functions) to every agent's context, plus a grounding rule: cite only what exists, call missing things "not implemented yet" |
| Memory was not growing | The memory extractor was too strict and returned nothing for Q&A turns | Extractor now writes 1-3 specific notes per involved agent every turn; failures are logged |

## Step 9 - Integration testing in the browser

I ran the full stack and tested from the real UI: logged in as the demo issuer, issued a certificate (watched the steps), opened the verify link and saw **Valid**, uploaded the PDF (Valid), revoked it and saw **Revoked** with the reason. This caught integration details that unit tests could not.

## Step 10 - UI polish

Added animated result cards, step progress during issuing, toast notifications, lazy-loaded pages, loading states, and a clear proof panel. Then wrote this documentation.

## What I learned

- **Hash on chain, data off chain**: proof without privacy risk or high gas cost.
- A **written interface spec** lets many people (or agents) build in parallel with few conflicts.
- Always build a **fallback** (mock chain, local IPFS) so demos survive infrastructure failure.
- External services change: the retired model taught me to make providers **configurable**, not hard-coded.
- Custodial design trades some decentralisation for usability; being honest about that trade-off is part of good engineering.
- Tests (29, 100% line coverage) give confidence to refactor.
- LLM features need guardrails: timeouts, tolerant parsing, memory limits, de-duplication.
