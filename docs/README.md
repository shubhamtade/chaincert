# ChainCert Documentation

These documents help you submit, present and defend the ChainCert project. Read them in this order the night before.

| # | File | What it gives you | Time |
|---|------|-------------------|------|
| 1 | [01-project-overview.md](01-project-overview.md) | What the project is, architecture, flows, security, limits | 20 min |
| 2 | [02-project-journey.md](02-project-journey.md) | The story of how it was built, problems and lessons | 10 min |
| 3 | [03-how-to-run-and-demo.md](03-how-to-run-and-demo.md) | Run it, demo script, troubleshooting | 10 min |
| 4 | [interview-qa/](interview-qa/) | Viva and interview questions, Basic to Advanced | as needed |

## Interview Q&A index

| File | Topic |
|------|-------|
| [01-blockchain-and-web3.md](interview-qa/01-blockchain-and-web3.md) | Blockchain basics, hashing, gas, wallets |
| [02-smart-contracts-solidity.md](interview-qa/02-smart-contracts-solidity.md) | Solidity, AccessControl, testing, upgrades |
| [03-backend-fastapi-python.md](interview-qa/03-backend-fastapi-python.md) | FastAPI, JWT, async, web3.py |
| [04-database-mongodb.md](interview-qa/04-database-mongodb.md) | MongoDB model, indexes, replay |
| [05-frontend-react-tailwind.md](interview-qa/05-frontend-react-tailwind.md) | React, routing, in-browser hashing, QR |
| [06-ipfs-pdf-qr-and-hashing.md](interview-qa/06-ipfs-pdf-qr-and-hashing.md) | IPFS, canonical JSON, file hash vs data hash |
| [07-security-and-privacy.md](interview-qa/07-security-and-privacy.md) | Threats, key custody, privacy |
| [08-ai-agents-and-llm.md](interview-qa/08-ai-agents-and-llm.md) | LLMs, multi-agent team, memory, retrieval |
| [09-system-design-and-architecture.md](interview-qa/09-system-design-and-architecture.md) | Design, scaling, production path |
| [10-testing-devops-deployment.md](interview-qa/10-testing-devops-deployment.md) | Tests, coverage, CI, deployment |
| [11-project-specific-viva.md](interview-qa/11-project-specific-viva.md) | 30+ questions about exactly this project |

## Quick facts to memorise

| Item | Value |
|------|-------|
| Backend | FastAPI, port 8020 |
| Frontend | React + Vite + Tailwind, port 5180 |
| Database | MongoDB, db name `chaincert` |
| Chain | Hardhat local node, port 8545, chainId 31337, fallback to simulated "mock" chain |
| Contract | `ChainCertRegistry.sol`, Solidity 0.8.24, OpenZeppelin v5 |
| Contract tests | 29 passing, 100% line coverage |
| Gas | issue about 154k, revoke about 51k, addIssuer about 113k, deploy 1.33M |
| LLM | NVIDIA NIM, model `nvidia/nemotron-3-ultra-550b-a55b` (switchable) |
| Logins | admin `admin@chaincert.local` / `admin123`, issuer `demo@institute.edu` / `demo123` |

One-sentence pitch: *"ChainCert stores only the fingerprint of a certificate on a blockchain, so anyone can verify it in seconds without trusting a server, while personal data stays off-chain."*
