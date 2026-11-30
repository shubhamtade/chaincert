# ChainCert — Complete Project Document

Nov 28, 2026 · @shubham

## 1. Overview

ChainCert lets an institution issue certificates whose fingerprint (a hash) is recorded on a blockchain. Anyone can verify a certificate in seconds by scanning its QR code or uploading the PDF, with no login and no phone call to the issuer. The stack is Solidity smart contracts built with Hardhat, Ethers.js for the app, IPFS for the certificate file and metadata, and a React frontend.

### Problem

- Fake degrees, course certificates and experience letters are cheap to make with any PDF editor.
- Employers and admission teams verify by email or phone. It takes days, costs staff time, and fails if the issuer has closed or changed systems.
- Institutions have no simple way to revoke a certificate that was issued in error or withdrawn.
- Students can lose the original paper or the issuer's portal can go offline.

### Goals

1. Issue a tamper-proof certificate in under 1 minute, with a PDF that has a QR code.
2. Verify any certificate in under 5 seconds by QR scan, certificate ID or PDF upload, without a wallet.
3. Detect any change to the certificate: one edited character fails verification.
4. Support revocation with a reason, visible to verifiers immediately.
5. Keep personal data off the chain; store only hashes and IDs on-chain.
6. Keep cost per certificate low: a few paise to a few rupees on an L2, near zero with batch issuance.
7. Ship a polished open-source demo that helps win Web3 freelance projects and hackathons.

### Scope

| In scope (v1) | Out of scope (v1) |
| --- | --- |
| Single-issuer and multi-issuer (registered institutions) | Token-gated job marketplace |
| Issue single certificate and CSV bulk issue | Full W3C Verifiable Credentials wallet support (Phase 3) |
| PDF generation with QR code | Mobile app (web works on phones) |
| Verification by QR, ID or PDF upload | Paid SaaS billing |
| Revocation with reason | Mainnet deployment for real institutions (needs legal review) |
| IPFS storage of metadata and PDF | Storing raw personal data on-chain |
| Public verification page and issuer dashboard | Cross-chain bridging |

### Users

- **Super admin (platform owner, you):** deploys contracts, approves institutions as issuers, can pause the contract in an emergency.
- **Issuer (college, training institute, company HR):** designs templates, issues and revokes certificates, sees history.
- **Holder (student, employee):** receives the certificate by email/link, downloads PDF, shares the verification link on LinkedIn.
- **Verifier (employer, university, anyone):** scans QR or uploads PDF and sees a clear valid / revoked / not found result.

### Success metrics

| Metric | Target |
| --- | --- |
| Verification time (QR scan → result) | ≤ 5 s |
| Issue time (single certificate, confirmed on chain) | ≤ 30 s on an L2 testnet |
| Bulk issue | 500 certificates in one transaction via Merkle root (Phase 2) |
| Tamper detection | 100% of modified PDFs/data fail in tests |
| Gas per single issue | Measure and record; aim for under 100k gas |
| Contract test coverage | ≥ 95% lines |
| Personal data on-chain | Zero |

## 2. Features

The MVP covers issue, verify and revoke end to end with QR codes and PDFs. Phase 2 adds bulk Merkle issuance, gasless issuing and email delivery. Phase 3 adds standards (W3C Verifiable Credentials, soulbound NFTs) and multi-chain support.

### Feature list

| # | Feature | Details | Phase |
| --- | --- | --- | --- |
| 1 | Issuer registry | Super admin adds/removes issuer wallets with name, website, logo CID, verified flag | MVP |
| 2 | Issue single certificate | Form: holder name, email, course, grade, issue date, expiry (optional) → hash on chain | MVP |
| 3 | Certificate ID | Human-friendly ID like `CC-2026-7F3A9K` plus on-chain `bytes32 certId` | MVP |
| 4 | IPFS storage | Metadata JSON + PDF pinned to IPFS (Pinata or Storacha); CID stored on chain | MVP |
| 5 | PDF generation | Template with logo, holder name, course, date, signature image, cert ID, QR code | MVP |
| 6 | QR code | Encodes `https://chaincert.app/verify/{certId}` | MVP |
| 7 | Verify by QR / ID | Public page reads the contract, re-hashes IPFS metadata, shows result | MVP |
| 8 | Verify by PDF upload | Hash the uploaded file in the browser; compare with on-chain file hash | MVP |
| 9 | Revocation | Issuer revokes with reason code + text; verifiers see "Revoked on \<date>: \<reason>" | MVP |
| 10 | Issuer dashboard | List, search, filter, revoke, re-download, view transaction on explorer | MVP |
| 11 | Wallet connect | MetaMask / injected wallets via Ethers.js (or wagmi + RainbowKit) | MVP |
| 12 | Network guard | Prompt to switch to the right chain; show testnet badge | MVP |
| 13 | Bulk issue (CSV) | Upload CSV → preview → build Merkle tree → one transaction stores the root | Phase 2 |
| 14 | Email delivery | Send holder a link + PDF (Resend / SendGrid / SMTP) | Phase 2 |
| 15 | Gasless issuing | Backend relayer pays gas (meta-transactions or a sponsored smart account), so issuers need no crypto | Phase 2 |
| 16 | Template designer | Drag fields onto background, choose fonts/colours, save as template | Phase 2 |
| 17 | Expiry | Certificates with valid-until date; verifier shows "Expired" | Phase 2 |
| 18 | Holder page | Holder enters email + OTP to see all their certificates; LinkedIn "Add to profile" button | Phase 2 |
| 19 | Analytics | Issued/verified/revoked counts, verifications per certificate | Phase 2 |
| 20 | Soulbound NFT option | Non-transferable ERC-721 (ERC-5192 style) minted to holder wallet | Phase 3 |
| 21 | W3C Verifiable Credentials | Export as VC JSON signed by issuer DID | Phase 3 |
| 22 | Multi-sig issuers | Gnosis Safe as issuer for large institutions | Phase 3 |
| 23 | Multi-chain | Deploy on Polygon, Base, Arbitrum; verifier checks the chain in the QR | Phase 3 |
| 24 | Public API + widget | REST API and embeddable "Verified by ChainCert" badge | Phase 3 |

### Roles and permissions

| Action | Super admin | Issuer | Holder | Verifier |
| --- | --- | --- | --- | --- |
| Add / remove issuers | Yes | No | No | No |
| Pause / unpause contract | Yes | No | No | No |
| Issue certificate | No (unless also issuer) | Yes | No | No |
| Revoke own certificate | No | Yes | No | No |
| View own issued list | All | Own | Own received | No |
| Verify | Yes | Yes | Yes | Yes (no login) |

### Verification results

- **Valid:** found on chain, hash matches, not revoked, issuer active, not expired.
- **Revoked:** found, but revoked; show date and reason.
- **Expired:** found and valid but past its expiry date.
- **Tampered:** found, but the uploaded PDF or metadata hash doesn't match.
- **Issuer removed:** issued by an issuer the admin has since removed; show a warning with the issue date.
- **Not found:** no record for this ID.

## 3. Architecture

ChainCert has three layers: the smart contract (source of truth for hashes and status), IPFS (certificate files and metadata), and the apps around them (issuer dashboard, public verify page, and a helper backend). Verification never depends on the backend.

&#91;embedded content: ChainCert architecture · 6 components\]

Issuers write to IPFS through the backend and to the contract with their wallet. Verifiers read the contract and IPFS directly, with no wallet and no login.

### What lives where

| Data | Location | Why |
| --- | --- | --- |
| `dataHash`, `fileHash`, issuer, dates, revocation, CID | Smart contract | Tamper-proof, public, permanent |
| Metadata JSON, PDF, logos | IPFS | Cheap, content-addressed (CID changes if content changes) |
| Holder email, search index, verification counts | PostgreSQL (backend) | Private and fast; rebuilt from events if lost |
| API keys (Pinata, email, relayer) | Backend env | Never exposed to browsers |

### Design decisions

- **Hash on-chain, data off-chain:** keeps gas low and personal data out of a permanent public ledger.
- **Backend optional for verification:** if your server is down, the verify page still works from RPC + IPFS gateway.
- **One contract for all issuers:** a single address to trust and display; issuers are approved by the admin.
- **L2 / Polygon:** low fees and fast confirmations make per-certificate issuing practical.
- **Not upgradeable in v1:** simpler and more trustworthy; new versions are new deployments listed in the app.

## 4. Tech stack, networks and costs

Build with Solidity 0.8.x + OpenZeppelin, test and deploy with Hardhat, talk to the chain with Ethers.js v6, store files on IPFS via Pinata, and deploy to Polygon Amoy (testnet) first, then Polygon PoS or Base for production. Versions below are suggestions; check what's current when you start.

### Software

| Layer | Choice | Why / notes |
| --- | --- | --- |
| Smart contracts | Solidity ^0.8.24 | Custom errors, built-in overflow checks |
| Contract libraries | OpenZeppelin Contracts v5 (`AccessControl`, `Pausable`, `MerkleProof`, `ECDSA`, `EIP712`) | Audited building blocks |
| Dev framework | Hardhat (+ `@nomicfoundation/hardhat-toolbox`) | Compile, test, deploy, verify, local node |
| Testing | Mocha + Chai + Hardhat Network Helpers, `hardhat-gas-reporter`, `solidity-coverage` | Unit tests, gas, coverage |
| Static analysis | Slither, Solhint | Catch common bugs |
| Deployment | Hardhat Ignition (or scripts) + `hardhat-verify` | Reproducible deploys; verified source on explorer |
| Chain library | Ethers.js v6 | Contract calls, hashing (`keccak256`, `solidityPackedKeccak256`) |
| Wallet UI | MetaMask via `BrowserProvider`; optional wagmi + RainbowKit | Connect, switch network |
| RPC | Alchemy / Infura / QuickNode free tier | Reliable reads and writes |
| IPFS | Pinata (SDK + dedicated gateway) or Storacha (formerly web3.storage) | Pin metadata JSON and PDFs |
| Merkle trees | `@openzeppelin/merkle-tree` | Bulk issuance (Phase 2) |
| Frontend | React 18 + Vite + TypeScript | Fast dev |
| UI | Tailwind CSS + shadcn/ui, lucide-react | Clean UI |
| PDF | `pdf-lib` (browser) or Puppeteer (backend) | Generate certificates |
| QR | `qrcode` (generate), `html5-qrcode` (scan with camera) | Issue and verify |
| Data fetching | TanStack Query | Cache contract and API reads |
| Backend (optional but recommended) | Node.js 20 + Express or NestJS / or FastAPI | Pinata keys, emails, relayer, indexer |
| Database (optional) | PostgreSQL + Prisma | Fast search of issued certificates (mirror of events) |
| Indexing (optional) | The Graph subgraph or your own event listener | Query certificates by issuer |
| Email | Resend / SendGrid / Nodemailer | Holder delivery |
| Hosting | Vercel / Netlify (frontend), Render / Railway (backend) | Free tiers for demo |
| CI | GitHub Actions | Compile, test, coverage, lint |

### Networks

| Network | Use | Notes |
| --- | --- | --- |
| Hardhat local (chainId 31337) | Dev and tests | Instant, free |
| Polygon Amoy testnet (chainId 80002) | Demo | Free test POL from faucets |
| Ethereum Sepolia / Base Sepolia | Alternate demo | Good explorer support |
| Polygon PoS mainnet / Base mainnet | Production | Low fees; pick based on client preference |
| Ethereum mainnet | Avoid for per-certificate issuing | Fees too high; fine for storing occasional Merkle roots |

Chain IDs and faucet availability change over time; confirm them on the network's official docs before deploying.

### Cost model

- **Single issue:** one storage-heavy transaction (\~60k–100k gas, measure it). On an L2 or Polygon this is usually a fraction of a rupee to a few rupees depending on gas price.
- **Bulk issue (Phase 2):** one transaction stores one Merkle root for hundreds of certificates, so cost per certificate drops close to zero.
- **IPFS:** Pinata free tier for the demo; paid plan for production volume.
- **RPC:** free tiers are enough for demo traffic.
- **Relayer wallet (Phase 2):** platform pays gas and bills institutions per certificate.

Record real numbers from `hardhat-gas-reporter` and a testnet run in the README.

## 5. Smart contract design

One contract, `ChainCertRegistry`, stores per certificate: two 32-byte hashes, the issuer address, timestamps, revocation info and an IPFS CID. It uses OpenZeppelin `AccessControl` for roles and `Pausable` for emergencies, and emits events so the frontend and indexer can track everything. It isn't upgradeable in v1: a new version is a new deployment, and old certificates stay verifiable on the old address.

### Storage

| Item | Type | Meaning |
| --- | --- | --- |
| `certs[certId]` | `Certificate` struct | Main record keyed by `bytes32 certId` |
| `Certificate.dataHash` | `bytes32` | keccak256 of the canonical metadata JSON (salted, see section 6) |
| `Certificate.fileHash` | `bytes32` | keccak256 (or SHA-256) of the final PDF bytes |
| `Certificate.issuer` | `address` | Issuer wallet that created it |
| `Certificate.issuedAt` / `expiresAt` / `revokedAt` | `uint64` | Unix seconds; 0 = none |
| `Certificate.revokeReason` | `uint8` | 1 issued in error, 2 withdrawn, 3 superseded, 4 fraud, 5 other |
| `Certificate.cid` | `string` | IPFS CID of the metadata JSON |
| `issuers[addr]` | `Issuer` struct | name, metadata CID (logo, website), active flag, addedAt |
| `batches[root]` (Phase 2) | `Batch` struct | issuer, issuedAt, CID of batch manifest |
| `revokedLeaves[leaf]` (Phase 2) | `uint64` | Revocation time for a certificate inside a batch |

### Roles

- `DEFAULT_ADMIN_ROLE`: super admin (ideally a Gnosis Safe multisig in production). Grants and revokes other roles.
- `ISSUER_ROLE`: approved institutions.
- `PAUSER_ROLE`: can pause issuing in an emergency. Verification (view functions) keeps working while paused.

### Functions

| Function | Who | What it does |
| --- | --- | --- |
| `addIssuer(address, string name, string metaCid)` | admin | Grants `ISSUER_ROLE`, stores profile, emits `IssuerAdded` |
| `removeIssuer(address)` | admin | Revokes role, marks inactive (old certificates stay readable) |
| `issue(bytes32 certId, bytes32 dataHash, bytes32 fileHash, uint64 expiresAt, string cid)` | issuer | Reverts if ID exists; stores record; emits `CertificateIssued` |
| `issueBatch(bytes32 root, string manifestCid)` | issuer | Phase 2: stores Merkle root; emits `BatchIssued` |
| `revoke(bytes32 certId, uint8 reason)` | original issuer | Sets `revokedAt` and reason; emits `CertificateRevoked` |
| `revokeLeaf(bytes32 root, bytes32 leaf, uint8 reason)` | batch issuer | Phase 2: revoke one certificate inside a batch |
| `getCertificate(bytes32 certId)` | anyone (view) | Returns the full struct |
| `verify(bytes32 certId, bytes32 dataHash)` | anyone (view) | Returns status enum: NotFound, Valid, Revoked, Expired, Mismatch, IssuerInactive |
| `verifyFile(bytes32 certId, bytes32 fileHash)` | anyone (view) | Same check against the PDF hash |
| `verifyLeaf(bytes32 root, bytes32[] proof, bytes32 leaf)` | anyone (view) | Phase 2: Merkle proof check + revocation |
| `pause()` / `unpause()` | pauser | Stop or resume issuing |

### Events

```solidity
event IssuerAdded(address indexed issuer, string name, string metaCid);
event IssuerRemoved(address indexed issuer);
event CertificateIssued(bytes32 indexed certId, address indexed issuer, bytes32 dataHash, bytes32 fileHash, string cid, uint64 expiresAt);
event CertificateRevoked(bytes32 indexed certId, address indexed issuer, uint8 reason, uint64 revokedAt);
event BatchIssued(bytes32 indexed root, address indexed issuer, string manifestCid, uint256 count);
```

### Contract code (MVP)

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

contract ChainCertRegistry is AccessControl, Pausable {
    bytes32 public constant ISSUER_ROLE = keccak256("ISSUER_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    enum Status { NotFound, Valid, Revoked, Expired, Mismatch, IssuerInactive }

    struct Certificate {
        bytes32 dataHash;
        bytes32 fileHash;
        address issuer;
        uint64 issuedAt;
        uint64 expiresAt;
        uint64 revokedAt;
        uint8 revokeReason;
        string cid;
    }

    struct Issuer {
        string name;
        string metaCid;
        bool active;
        uint64 addedAt;
    }

    mapping(bytes32 => Certificate) private certs;
    mapping(address => Issuer) public issuers;
    uint256 public totalIssued;

    error AlreadyExists(bytes32 certId);
    error NotFound(bytes32 certId);
    error NotOriginalIssuer();
    error AlreadyRevoked();
    error InvalidInput();

    event IssuerAdded(address indexed issuer, string name, string metaCid);
    event IssuerRemoved(address indexed issuer);
    event CertificateIssued(bytes32 indexed certId, address indexed issuer, bytes32 dataHash, bytes32 fileHash, string cid, uint64 expiresAt);
    event CertificateRevoked(bytes32 indexed certId, address indexed issuer, uint8 reason, uint64 revokedAt);

    constructor(address admin) {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(PAUSER_ROLE, admin);
    }

    function addIssuer(address account, string calldata name, string calldata metaCid)
        external onlyRole(DEFAULT_ADMIN_ROLE)
    {
        if (account == address(0) || bytes(name).length == 0) revert InvalidInput();
        issuers[account] = Issuer(name, metaCid, true, uint64(block.timestamp));
        _grantRole(ISSUER_ROLE, account);
        emit IssuerAdded(account, name, metaCid);
    }

    function removeIssuer(address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        issuers[account].active = false;
        _revokeRole(ISSUER_ROLE, account);
        emit IssuerRemoved(account);
    }

    function issue(
        bytes32 certId,
        bytes32 dataHash,
        bytes32 fileHash,
        uint64 expiresAt,
        string calldata cid
    ) external onlyRole(ISSUER_ROLE) whenNotPaused {
        if (certId == bytes32(0) || dataHash == bytes32(0)) revert InvalidInput();
        if (expiresAt != 0 && expiresAt <= block.timestamp) revert InvalidInput();
        if (certs[certId].issuer != address(0)) revert AlreadyExists(certId);

        certs[certId] = Certificate({
            dataHash: dataHash,
            fileHash: fileHash,
            issuer: msg.sender,
            issuedAt: uint64(block.timestamp),
            expiresAt: expiresAt,
            revokedAt: 0,
            revokeReason: 0,
            cid: cid
        });
        unchecked { totalIssued++; }
        emit CertificateIssued(certId, msg.sender, dataHash, fileHash, cid, expiresAt);
    }

    function revoke(bytes32 certId, uint8 reason) external whenNotPaused {
        Certificate storage c = certs[certId];
        if (c.issuer == address(0)) revert NotFound(certId);
        if (c.issuer != msg.sender) revert NotOriginalIssuer();
        if (c.revokedAt != 0) revert AlreadyRevoked();
        if (reason == 0 || reason > 5) revert InvalidInput();
        c.revokedAt = uint64(block.timestamp);
        c.revokeReason = reason;
        emit CertificateRevoked(certId, msg.sender, reason, c.revokedAt);
    }

    function getCertificate(bytes32 certId) external view returns (Certificate memory) {
        return certs[certId];
    }

    function verify(bytes32 certId, bytes32 dataHash) public view returns (Status) {
        Certificate storage c = certs[certId];
        if (c.issuer == address(0)) return Status.NotFound;
        if (c.dataHash != dataHash) return Status.Mismatch;
        return _status(c);
    }

    function verifyFile(bytes32 certId, bytes32 fileHash) external view returns (Status) {
        Certificate storage c = certs[certId];
        if (c.issuer == address(0)) return Status.NotFound;
        if (c.fileHash != fileHash) return Status.Mismatch;
        return _status(c);
    }

    function _status(Certificate storage c) private view returns (Status) {
        if (c.revokedAt != 0) return Status.Revoked;
        if (c.expiresAt != 0 && block.timestamp > c.expiresAt) return Status.Expired;
        if (!issuers[c.issuer].active) return Status.IssuerInactive;
        return Status.Valid;
    }

    function pause() external onlyRole(PAUSER_ROLE) { _pause(); }
    function unpause() external onlyRole(PAUSER_ROLE) { _unpause(); }
}
```

Design notes:

- Only the original issuer can revoke. If a college's wallet is lost, the admin removes that issuer; verifiers then see "Issuer inactive" with the issue date and can judge.
- `IssuerInactive` is a warning, not "fake": the certificate was valid when issued. The UI shows it in amber.
- Strings for CIDs cost more gas than `bytes32`. Fine for v1; Phase 2 can store the CID's raw digest as `bytes32`.
- Never loop over all certificates on-chain; listing comes from events/indexer.
- Phase 2 adds `issueBatch`, `revokeLeaf` and `verifyLeaf` using OpenZeppelin `MerkleProof.verify`, with leaves built as `keccak256(bytes.concat(keccak256(abi.encode(certId, dataHash))))` to block second-preimage attacks.

## 6. Certificate data, hashing, IPFS, PDF and QR

Each certificate is a canonical JSON object. Its salted keccak256 hash goes on-chain as `dataHash`, the final PDF's hash goes on-chain as `fileHash`, and the JSON (and optionally the PDF) is pinned to IPFS. The QR code holds only a verification URL with the certificate ID, never personal data.

### Certificate ID

- Human ID: `CC-{YEAR}-{6 random base32 chars}`, e.g. `CC-2026-7F3A9K`. Generate with a crypto-secure RNG; retry if it already exists.
- On-chain ID: `certId = keccak256(abi.encodePacked(issuerAddress, humanId))`. Including the issuer prevents two issuers clashing on the same human ID.

### Metadata JSON (schema v1)

```json
{
  "schema": "chaincert/v1",
  "certId": "CC-2026-7F3A9K",
  "issuer": {
    "address": "0xAbC...123",
    "name": "Example Institute of Technology",
    "website": "https://example.edu"
  },
  "holder": {
    "name": "Priya Sharma",
    "emailHash": "0x9f2c..." 
  },
  "credential": {
    "title": "Full-Stack Web Development",
    "type": "Course Completion",
    "grade": "A",
    "hours": 120,
    "description": "Completed a 12-week program covering React, Node.js and MongoDB."
  },
  "issuedOn": "2026-11-28",
  "expiresOn": null,
  "templateId": "tmpl_default_v1",
  "salt": "0x5d1e...32 random bytes"
}
```

Names and values above are illustrative.

### Canonical hashing

Hashes only match if every system serialises the JSON the same way.

1. Remove nothing, add nothing: hash exactly the stored object.
2. Canonicalise with RFC 8785 (JSON Canonicalization Scheme): sorted keys, no extra whitespace, fixed number formatting. Use the `canonicalize` npm package.
3. `dataHash = keccak256(toUtf8Bytes(canonicalJson))` with Ethers.js.
4. The random 32-byte `salt` stops anyone from guessing a hash by trying common names and courses.
5. `fileHash = keccak256(pdfBytes)` of the exact final PDF file (after QR is embedded). Any re-save, even by a PDF viewer, changes this hash, so file verification is strict; ID/QR verification is the main path.

```ts
import canonicalize from "canonicalize";
import { keccak256, toUtf8Bytes, hexlify, randomBytes } from "ethers";

export function buildMetadata(input: CertInput) {
  return { schema: "chaincert/v1", ...input, salt: hexlify(randomBytes(32)) };
}
export function hashMetadata(meta: object) {
  return keccak256(toUtf8Bytes(canonicalize(meta)!));
}
export function hashFile(bytes: Uint8Array) {
  return keccak256(bytes);
}
```

### IPFS storage

| Item | Pinned? | Notes |
| --- | --- | --- |
| Metadata JSON | Yes (public) | CID stored on-chain; verifier fetches and re-hashes it |
| Certificate PDF | Optional | Public mode: pinned, CID inside metadata as `pdfCid`. Private mode: not pinned; holder keeps the PDF |
| Issuer logo + profile | Yes | CID in `issuers[addr].metaCid` |
| Templates | Yes | Background image + layout JSON |
| Batch manifest (Phase 2) | Yes, or encrypted | List of leaves for a Merkle root |

- Upload with the Pinata SDK from the backend so the API key never reaches the browser.
- Use CIDv1 (`bafy...`). Read through your Pinata dedicated gateway, with public gateways (`ipfs.io`, `dweb.link`) as fallback.
- Pin in at least two places for production (Pinata + Storacha or your own IPFS node), since unpinned data can disappear.

### Privacy modes

| Mode | What's public | Use when |
| --- | --- | --- |
| Public (default demo) | Metadata JSON with holder name, course, date; optional PDF | Course certificates people share on LinkedIn |
| Minimal | Metadata with only cert ID, title, issuer, date; holder name kept off IPFS, hash still includes it | Holder name verified only when the verifier has the PDF/JSON |
| Encrypted | Metadata encrypted with AES-GCM; key inside the QR link fragment (`#k=...`), never sent to the server | Degrees, HR letters, anything sensitive |

Email is never stored in plain text on IPFS or on-chain; only a salted hash if needed.

### PDF design

- A4 landscape, 300 DPI background, embedded fonts (e.g. Inter + a serif for the name).
- Fields: issuer logo, title, "This certifies that", holder name, course, grade/hours, issue date, certificate ID, signature image + signatory name and designation, QR code (bottom right, at least 2.5 cm), "Verify at chaincert.app/verify" text, small footer with chain name and contract address.
- Generate with `pdf-lib` in the browser (no server) or Puppeteer from an HTML template (better typography).
- Set PDF metadata (Title, Author = issuer, Subject = cert ID, Keywords = `chaincert`) and add the metadata CID as a custom field.

### QR code

- Content: `https://chaincert.app/verify/CC-2026-7F3A9K?c=80002` (cert ID + chain ID). For encrypted mode append `#k=<base64url key>`.
- Error correction level M or Q; quiet zone of 4 modules; dark on white.
- Optional issuer logo in the centre only with level H.
- Test scanning from a printout and from a phone screen.

## 7. Issue, verify and revoke flows

Issuing builds the data, makes the PDF, pins to IPFS, then writes the hashes on-chain in one transaction. Verifying reads the chain (free, no wallet), fetches the IPFS metadata, and re-hashes it in the browser. Revoking is one transaction from the original issuer.

### Issue (single)

1. Issuer connects wallet; the app checks the network and that the wallet has `ISSUER_ROLE`.
2. Issuer fills the form (or picks a template) and clicks **Preview**.
3. App generates the human ID and `certId`.
4. App renders the PDF with the QR code (the QR only needs the ID) and computes `fileHash`.
5. Backend pins the PDF to IPFS (public mode only) → `pdfCid`.
6. App builds the metadata with a fresh salt, `fileHash` and `pdfCid`, then computes `dataHash`. Hash last: any later change to the JSON breaks it.
7. Backend pins the metadata JSON → `cid`.
8. App calls `issue(certId, dataHash, fileHash, expiresAt, cid)`; issuer confirms in MetaMask.
9. App waits for 1–2 confirmations, then shows success with the transaction link, PDF download and verification link.
10. Backend (optional) stores the record and emails the holder.

```ts
import { BrowserProvider, Contract, keccak256, solidityPacked } from "ethers";
import abi from "./abi/ChainCertRegistry.json";

const provider = new BrowserProvider(window.ethereum);
const signer = await provider.getSigner();
const registry = new Contract(import.meta.env.VITE_CONTRACT_ADDRESS, abi, signer);

const certId = keccak256(solidityPacked(["address", "string"], [await signer.getAddress(), humanId]));
const tx = await registry.issue(certId, dataHash, fileHash, expiresAt ?? 0, cid);
const receipt = await tx.wait(1);
console.log("issued in block", receipt.blockNumber, receipt.hash);
```

### Verify by QR or ID

1. Verifier scans the QR (phone camera opens the link) or types the ID on `/verify`.
2. Page uses a read-only `JsonRpcProvider` (no wallet) and the chain ID from the link.
3. App needs the issuer address to rebuild `certId`. Either the QR link carries `?i=<issuer>`, or the backend/indexer maps human ID → `certId`. Simplest: put both `certId` (hex) and human ID in the link.
4. Calls `getCertificate(certId)`. Not found → "Not found".
5. Fetches metadata from IPFS by `cid`, canonicalises and hashes it, calls `verify(certId, hash)`.
6. Shows a result card: status colour + icon, holder name, course, issuer name + verified badge, issue date, expiry, revocation reason, transaction link, contract link, "Download original PDF" (if public).
7. Logs an anonymous verification count (backend, optional).

### Verify by PDF upload

1. Verifier drops the PDF on `/verify`.
2. Browser reads the bytes and computes `fileHash`; the file never leaves the device.
3. App reads the cert ID from the PDF metadata (or asks for it), then calls `verifyFile(certId, fileHash)`.
4. Mismatch → "This file was changed after issue" and a link to the on-chain record so they can compare.

### Revoke

1. Issuer opens the certificate in the dashboard, clicks **Revoke**, picks a reason and adds a note.
2. App calls `revoke(certId, reason)`; the note is pinned as a small JSON and linked in the backend (not on-chain, to save gas).
3. Verification now shows "Revoked on \<date>: \<reason>". The holder gets an email (optional).

### Bulk issue (Phase 2)

1. Upload CSV (name, email, course, grade, date); validate and preview errors row by row.
2. For each row: ID, metadata, salt, PDF, hashes.
3. Build a Merkle tree with `@openzeppelin/merkle-tree` over `(certId, dataHash)`.
4. Pin all metadata files and a manifest (root, leaves, CIDs, proofs).
5. One `issueBatch(root, manifestCid)` transaction.
6. Each PDF's QR link includes the root; verification fetches the proof from the manifest and calls `verifyLeaf`.
7. Zip all PDFs for download and/or email each holder.

### Gasless issuing (Phase 2)

The issuer signs an EIP-712 typed message ("issue certId, dataHash...") with no gas. The platform's relayer submits it via an `issueWithSig` function that checks the signature with OpenZeppelin `ECDSA` + `EIP712` and a per-issuer nonce. The platform pays gas and bills the institution in rupees.

## 8. Backend API and database

The chain is the source of truth; the backend is a helper. It keeps Pinata and email keys secret, indexes contract events into PostgreSQL for fast search, sends emails, and later runs the gasless relayer. If the backend goes down, verification still works straight from the chain and IPFS.

### Responsibilities

- **IPFS proxy:** upload PDFs and JSON to Pinata with server-side keys; return CIDs.
- **Auth for issuers:** Sign-In with Ethereum (SIWE, EIP-4361): wallet signs a nonce, backend issues a JWT tied to that address and checks `ISSUER_ROLE` on-chain.
- **Indexer:** listens to `CertificateIssued`, `CertificateRevoked`, `IssuerAdded`, `IssuerRemoved` events (Ethers `contract.on` + periodic `queryFilter` backfill from the last saved block) and mirrors them into the DB.
- **Lookup:** human ID → `certId`, issuer, chain.
- **Email:** send holder links and PDFs; revocation notices.
- **Analytics:** count verifications (no IP stored, or hashed IP only).
- **Relayer (Phase 2):** submit EIP-712 signed issues and pay gas from a hot wallet with a spending limit.

### REST API (`/api/v1`)

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| GET | `/auth/nonce?address=` | SIWE nonce | public |
| POST | `/auth/verify` | Verify SIWE signature → JWT | public |
| POST | `/ipfs/file` | Upload PDF/image (multipart) → CID | issuer |
| POST | `/ipfs/json` | Upload metadata JSON → CID | issuer |
| POST | `/certificates` | Save draft/record after on-chain issue (txHash, certId, humanId, holder email) | issuer |
| GET | `/certificates` | Issuer's list: search, status filter, date range, pagination | issuer |
| GET | `/certificates/{humanId}` | Public lookup → certId, issuer, chainId, cid | public |
| POST | `/certificates/{id}/email` | (Re)send email to holder | issuer |
| POST | `/certificates/{id}/revoke-note` | Pin and link a revocation note | issuer |
| POST | `/batches` | Phase 2: upload CSV, return preview + errors | issuer |
| POST | `/batches/{id}/build` | Phase 2: build Merkle tree, pin manifest | issuer |
| GET | `/issuers` / `/issuers/{address}` | Public issuer directory | public |
| POST | `/issuers/requests` | Institution applies to become an issuer | public |
| PATCH | `/issuers/requests/{id}` | Admin approves/rejects (then calls `addIssuer` from admin wallet) | admin |
| POST | `/verify/log` | Increment verification count | public, rate-limited |
| POST | `/relay/issue` | Phase 2: relay signed issue | issuer |
| GET | `/health` | API, DB, RPC, Pinata status | public |

### Database tables (PostgreSQL + Prisma)

| Table | Key columns |
| --- | --- |
| `issuers` | address (PK), name, website, logo\_cid, meta\_cid, active, added\_at, added\_tx |
| `issuer_requests` | id, org\_name, contact\_name, email, website, document\_cid, status (`pending`/`approved`/`rejected`), reviewed\_by, created\_at |
| `certificates` | cert\_id (bytes32 hex, PK), human\_id (unique), issuer\_address, chain\_id, data\_hash, file\_hash, cid, pdf\_cid, holder\_name, holder\_email (encrypted), title, issued\_at, expires\_at, revoked\_at, revoke\_reason, revoke\_note\_cid, tx\_hash, block\_number, batch\_root |
| `batches` | root (PK), issuer\_address, manifest\_cid, count, tx\_hash, created\_at |
| `templates` | id, issuer\_address, name, background\_cid, layout\_json, created\_at |
| `verifications` | id, cert\_id, method (`qr`/`id`/`pdf`), result, created\_at |
| `sync_state` | chain\_id, contract\_address, last\_block |
| `nonces` | address, nonce, expires\_at |

Indexes: `certificates(issuer_address, issued_at)`, `certificates(human_id)`, `certificates(holder_email)` (on the hash), `verifications(cert_id)`.

### Indexer notes

- On start, backfill from `last_block` to the latest block in chunks of 2,000 blocks (RPC limits), then subscribe to live events.
- Wait for a few confirmations before marking records final; handle reorgs by re-checking the last \~20 blocks.
- The Graph subgraph is an alternative if you'd rather not run your own listener.

## 9. Frontend (React)

The frontend has two halves: a public verifier that needs no wallet and must work perfectly on a phone, and an issuer/admin dashboard that needs MetaMask. The verify page is what clients and judges try first, so polish it most.

### Pages

| Route | Page | What's on it |
| --- | --- | --- |
| `/` | Landing | Hero ("Certificates that can't be faked"), 3-step how it works, live stats (issued / verified), "Verify a certificate" and "For institutions" buttons |
| `/verify` | Verify | Three tabs: Scan QR (camera via `html5-qrcode`), Enter ID, Upload PDF (drag and drop, hashed in browser) |
| `/verify/:id` | Result | Big status banner (green Valid / red Revoked or Tampered / amber Expired or Issuer inactive / grey Not found), certificate preview, holder, course, issuer with verified badge, dates, on-chain proof panel (contract, tx hash, block, dataHash, CID with explorer/IPFS links), Download PDF, Share, "Report a problem" |
| `/issuers` | Issuer directory | Approved institutions with logo, website, count issued |
| `/apply` | Become an issuer | Form: organisation, contact, website, proof document upload |
| `/app` | Issuer dashboard | KPIs (issued, revoked, verifications this month), recent certificates, quick "Issue" button |
| `/app/issue` | Issue certificate | Form + live PDF preview side by side; steps indicator: Details → Preview → Upload to IPFS → Confirm in wallet → Done |
| `/app/bulk` | Bulk issue (Phase 2) | CSV template download, upload, row validation table, progress bar, ZIP download |
| `/app/certificates` | Certificates | Search by name/ID, filters (status, date, course), table with actions: view, download, copy link, email, revoke |
| `/app/certificates/:id` | Certificate detail | Preview, metadata, on-chain data, verification count, revoke dialog |
| `/app/templates` | Templates (Phase 2) | Upload background, place fields, preview |
| `/app/settings` | Issuer profile | Name, logo, website (pinned as issuer meta), signatory name + signature image |
| `/admin` | Super admin | Issuer requests (approve → sends `addIssuer` tx), active issuers (remove), pause/unpause, contract info |

### Key components

- `ConnectWallet`: connect, show short address + network badge, "Switch to Polygon Amoy" prompt (`wallet_switchEthereumChain`, then `wallet_addEthereumChain` if missing).
- `RoleGate`: reads `hasRole(ISSUER_ROLE, address)` and shows "You're not an approved issuer" with a link to `/apply`.
- `TxStepper`: shows each stage with spinners, errors (user rejected, insufficient funds, wrong network, reverted with custom error name) and a retry button.
- `CertificatePreview`: renders the PDF (pdf.js) or an HTML mirror of the template.
- `QrScanner`: camera permission handling, torch toggle, fallback to image upload.
- `StatusBanner`, `ProofPanel`, `CopyButton`, `ExplorerLink`, `IpfsLink`, `FileDropzone`, `ShareMenu` (LinkedIn, WhatsApp, copy).

### Data and state

- Read-only calls use a `JsonRpcProvider` from `VITE_RPC_URL`, so verification works without a wallet.
- Writes use `BrowserProvider(window.ethereum)`; or wagmi + viem hooks if you prefer (Ethers v6 stays for hashing).
- TanStack Query caches `getCertificate` and IPFS fetches; invalidate after issue/revoke.
- Decode custom errors from the ABI to show friendly messages (`AlreadyExists` → "This certificate ID is already used").
- Contract address and ABI come from a generated `contracts.json` per chain ID, written by the deploy script.

### UI details

- Verify page loads in under 2 s on 4G; lazy-load the QR scanner and PDF libraries.
- Status uses colour **and** icon **and** words, for accessibility.
- Show "Testnet demo" badge clearly while on Amoy.
- Dates in the viewer's locale; certificate dates as issued.
- Print-friendly result page (`@media print`) so HR can attach it to a file.
- Meta tags + Open Graph image per certificate for nice LinkedIn previews.

## 10. Repo structure, config and deployment

Use one monorepo with `contracts/` (Hardhat), `web/` (React), `server/` (Node API + indexer) and `shared/` (hashing code used by both web and server, so hashes always match). The deploy script writes the contract address and ABI into `shared/`.

### Folder layout

```text
chaincert/
├── contracts/
│   ├── contracts/ChainCertRegistry.sol
│   ├── test/                      # ChainCertRegistry.test.ts, batch.test.ts, fuzz tests
│   ├── ignition/modules/ChainCert.ts
│   ├── scripts/                   # add-issuer.ts, export-abi.ts, seed-demo.ts
│   ├── hardhat.config.ts
│   └── package.json
├── shared/
│   ├── src/hash.ts                # canonicalize + keccak, certId builder
│   ├── src/schema.ts              # zod schema for metadata v1
│   └── deployments/{chainId}.json # address + ABI (generated)
├── server/
│   ├── src/routes/                # auth, ipfs, certificates, issuers, batches, verify
│   ├── src/indexer/               # event listener + backfill
│   ├── src/services/              # pinata.ts, email.ts, relayer.ts
│   ├── prisma/schema.prisma
│   └── Dockerfile
├── web/
│   ├── src/pages/                 # Landing, Verify, Result, Dashboard, Issue, Certificates, Admin...
│   ├── src/components/            # ConnectWallet, TxStepper, QrScanner, StatusBanner...
│   ├── src/lib/                   # contract.ts, ipfs.ts, pdf.ts, qr.ts
│   └── vite.config.ts
├── docs/                          # architecture.png, screenshots, demo GIF
├── .github/workflows/ci.yml
├── docker-compose.yml             # postgres + server (+ local hardhat node for dev)
├── .env.example
└── README.md
```

Use pnpm or npm workspaces so `shared` is imported by both `web` and `server`.

### Hardhat config (sketch)

```ts
import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import "dotenv/config";

const config: HardhatUserConfig = {
  solidity: { version: "0.8.24", settings: { optimizer: { enabled: true, runs: 200 } } },
  networks: {
    amoy: { url: process.env.AMOY_RPC_URL!, accounts: [process.env.DEPLOYER_KEY!], chainId: 80002 },
    baseSepolia: { url: process.env.BASE_SEPOLIA_RPC_URL!, accounts: [process.env.DEPLOYER_KEY!], chainId: 84532 },
  },
  etherscan: { apiKey: process.env.ETHERSCAN_API_KEY },
  gasReporter: { enabled: true, currency: "USD" },
};
export default config;
```

Plugin names and the explorer-verification setup differ slightly between Hardhat versions; follow the docs for the version you install.

### Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `DEPLOYER_KEY` | contracts | Private key of a **separate** deploy wallet (never your main wallet) |
| `AMOY_RPC_URL` / `BASE_SEPOLIA_RPC_URL` | contracts, server | RPC endpoints |
| `ETHERSCAN_API_KEY` | contracts | Source verification on explorers |
| `ADMIN_ADDRESS` | contracts | Admin passed to constructor (a Safe in production) |
| `VITE_CHAIN_ID` / `VITE_RPC_URL` | web | Read-only provider |
| `VITE_CONTRACT_ADDRESS` | web | Or read from `shared/deployments` |
| `VITE_API_URL` | web | Backend base URL |
| `VITE_IPFS_GATEWAY` | web | e.g. your Pinata gateway |
| `PINATA_JWT` | server | IPFS uploads (server only) |
| `DATABASE_URL` | server | PostgreSQL |
| `JWT_SECRET` | server | Session tokens after SIWE |
| `RESEND_API_KEY` / SMTP vars | server | Emails |
| `EMAIL_ENC_KEY` | server | Encrypt holder emails at rest |
| `RELAYER_KEY` | server (Phase 2) | Hot wallet that pays gas; keep a low balance |
| `START_BLOCK` | server | Deployment block for the indexer |

### Deployment steps

1. `npx hardhat test` and `npx hardhat coverage` pass; run Slither.
2. Fund the deploy wallet with test POL from a faucet.
3. Deploy with Ignition: `npx hardhat ignition deploy ignition/modules/ChainCert.ts --network amoy`.
4. Verify source on the explorer with `hardhat-verify`.
5. Run `scripts/export-abi.ts` → writes `shared/deployments/80002.json`.
6. Run `scripts/add-issuer.ts` to add a demo institution wallet.
7. Deploy server (Render/Railway) with Postgres; set `START_BLOCK` to the deploy block.
8. Deploy web to Vercel; set env vars; custom domain like `chaincert.yourdomain`.
9. Seed 5–10 demo certificates, including one revoked and one expired, for the demo.
10. Production: transfer `DEFAULT_ADMIN_ROLE` to a Gnosis Safe and renounce it from the deploy wallet.

## 11. Security, privacy, testing and gas

The main risks are a stolen issuer key, personal data leaking through IPFS, and hashes that don't match because of inconsistent JSON. The mitigations are roles plus revocation and a multisig admin, privacy modes with salted hashes, and one shared hashing module tested on both sides.

### Smart contract security

- Access control on every state-changing function; only the original issuer can revoke.
- Custom errors, checks before effects, no external calls in `issue`/`revoke` (no reentrancy surface).
- No loops over unbounded arrays; no `tx.origin`; no `selfdestruct`/`delegatecall`.
- `Pausable` stops issuing without blocking verification.
- Admin role held by a Gnosis Safe (2-of-3) in production; deploy key renounced after setup.
- Run Slither and Solhint in CI; fix or document every finding.
- Get a peer review or a community audit before any mainnet use with real institutions.
- EIP-712 relaying (Phase 2): include `chainId`, contract address and per-issuer nonce to stop replay.
- Merkle leaves double-hashed (OpenZeppelin standard tree) to stop second-preimage attacks.

### Application security

- Pinata, email and relayer keys only on the server; never in Vite env (anything `VITE_*` is public).
- SIWE login with nonce expiry (5 min) and domain check; JWT 1 h.
- Rate-limit public endpoints (lookup, verify log, apply form).
- Validate uploads: PDF/PNG/JPG only, max 5 MB, scan MIME type, not just extension.
- CSP headers, HTTPS, CORS locked to your domain.
- Show the full contract address and chain on the result page so verifiers can't be fooled by a look-alike site.

### Privacy

- Nothing personal on-chain: only hashes, IDs, timestamps and CIDs.
- IPFS is public and effectively permanent once copied by others. Use Minimal or Encrypted mode for anything beyond course certificates.
- Salted hashes stop guessing attacks on `dataHash`.
- Holder emails encrypted at rest; only salted hashes in metadata.
- "Right to erasure" is hard on a blockchain: that's why personal data stays off-chain and off public IPFS in sensitive modes. In India, check obligations under the Digital Personal Data Protection Act, 2023 with the client before production.

### Testing plan

| Area | Tests |
| --- | --- |
| Roles | Only admin adds/removes issuers; non-issuer can't issue; removed issuer can't issue |
| Issue | Stores all fields; emits event; duplicate ID reverts; zero hash reverts; past expiry reverts; paused reverts |
| Revoke | Only original issuer; can't revoke twice; invalid reason reverts; event emitted |
| Verify | Every status: NotFound, Valid, Revoked, Expired (use `time.increase`), Mismatch, IssuerInactive |
| Batch (Phase 2) | Valid proof passes; wrong leaf or proof fails; leaf revocation works |
| Signatures (Phase 2) | Valid EIP-712 sig works; replay, wrong chain, wrong nonce fail |
| Fuzz | Random hashes and IDs with Hardhat + Foundry fuzzing (optional) |
| Hashing | Same metadata hashes identically in browser and Node; key order and whitespace don't change the hash; one changed character does |
| Frontend | Vitest for hash/QR/PDF utils; Playwright E2E: issue on local node → scan QR link → Valid; revoke → Revoked; edited PDF → Tampered |
| Indexer | Backfill + live events produce the same DB rows; restart resumes from `last_block` |

Targets: ≥ 95% line coverage on contracts, all E2E flows green in CI.

### Gas optimisation

- Pack the struct: `address` (20 bytes) + three `uint64` timestamps + `uint8` fit in two slots next to the two `bytes32` hashes.
- `calldata` for string inputs; custom errors instead of revert strings.
- Store the CID digest as `bytes32` instead of a string (Phase 2) to save a storage slot or more.
- Use batch Merkle roots for large volumes.
- Record gas per function from `hardhat-gas-reporter` in the README.

## 12. Roadmap, risks and launch plan

The MVP takes about 4 weeks part-time, with a testnet demo and GitHub launch in week 5. Bulk issuance and gasless issuing come next, because those are what institutions will ask for first.

### Build plan (one step after another)

1. **Week 1: Contracts.** Write `ChainCertRegistry`, full test suite, coverage ≥ 95%, Slither clean, deploy to Amoy and verify. *Gate: all statuses tested; contract verified on explorer.*
2. **Week 2: Shared + IPFS + PDF.** Metadata schema (zod), canonical hashing, cert ID, Pinata upload via a small server, PDF template with QR. *Gate: same hash in browser and Node; PDF scans correctly.*
3. **Week 3: Issuer app.** Wallet connect, network guard, role gate, Issue page with tx stepper, Certificates list, Revoke, Admin page. *Gate: issue and revoke on Amoy from the UI.*
4. **Week 4: Verifier + backend.** Verify page (QR / ID / PDF), result page with proof panel, indexer, SIWE auth, emails. *Gate: phone scan of printed PDF shows Valid in under 5 s.*
5. **Week 5: Ship.** README, architecture diagram, gas table, demo data, deploy web + server, 2-minute demo video. *Gate: a stranger can verify a demo certificate from the README link.*
6. **Phase 2 (weeks 6–10):** CSV bulk issue with Merkle roots, EIP-712 gasless issuing via relayer, template designer, expiry, holder page, analytics.
7. **Phase 3 (later):** soulbound NFT option, W3C Verifiable Credentials export, Safe-based issuers, multi-chain, public API and embeddable badge.

### Risks and mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Issuer private key stolen | Fake certificates issued in their name | Admin removes issuer; verifiers see issuer inactive; encourage Safe or hardware wallet; Phase 2 relayer means issuers don't hold hot keys |
| Hash mismatch from JSON differences | Valid certificates fail | One shared hashing module, RFC 8785 canonicalisation, cross-environment tests |
| IPFS content unpinned | Metadata can't be fetched | Pin in two services; backend keeps a copy; verification by PDF still works via `fileHash` |
| Personal data exposed on IPFS | Privacy complaint | Minimal/Encrypted modes, salted hashes, no emails in metadata |
| Testnet changes or faucet dry | Demo breaks | Keep deploy scripts for two testnets; record the demo video early |
| Institutions don't want crypto wallets | Low adoption | Gasless relayer + email login for issuers (Phase 2) |
| Phishing look-alike verify sites | Fake "valid" pages | Show contract address and chain; publish them on issuer websites; QR domain check |
| Gas spikes | Higher cost | L2 deployment, batch roots |
| Legal acceptance | Employers unsure it counts | Position as an extra verification layer alongside the signed paper certificate |

### Demo and portfolio plan

- **README:** problem, demo GIF (issue → scan → Valid → revoke → Revoked), architecture diagram, contract address with explorer link, gas table, quick start, roadmap.
- **Demo video (2 min):** issue a certificate, print/scan the QR on a phone, show Valid, edit the PDF and upload it to show Tampered, revoke and rescan to show Revoked.
- **Live demo:** Vercel site on Amoy with a demo issuer login and 10 seeded certificates (valid, revoked, expired).
- **Portfolio:** update the ChainCert card from "in progress" to "live" with GitHub, demo and video links.
- **Where to use it:** Web3 freelance gigs, Superteam projects, hackathons (Devfolio, ETHGlobal), and pitches to local colleges and training institutes.
- **Offer to clients:** "Blockchain-verified certificates for your institute in 2 weeks: issuing portal, QR verification page, bulk issue."

### Master checklist

- [ ] Contract written with roles, pause, issue, revoke, verify
- [ ] Tests for every status, ≥ 95% coverage, gas report
- [ ] Slither and Solhint clean
- [ ] Deployed and verified on Polygon Amoy
- [ ] Shared hashing module with cross-environment tests
- [ ] Metadata schema v1 + salt + cert ID generator
- [ ] Pinata upload through backend
- [ ] PDF template with QR
- [ ] Wallet connect, network switch, role gate
- [ ] Issue page with transaction stepper
- [ ] Certificates list + revoke
- [ ] Admin page: approve/remove issuers, pause
- [ ] Verify by QR, ID and PDF upload
- [ ] Result page with on-chain proof panel
- [ ] Indexer + PostgreSQL + SIWE auth
- [ ] Holder emails
- [ ] E2E tests in CI
- [ ] README, architecture diagram, gas table
- [ ] Live demo with seeded certificates
- [ ] 2-minute demo video, portfolio updated, LinkedIn post

### Open questions

- First target users: colleges, training institutes, or company HR (experience letters)? This decides the default privacy mode.
- Chain for production: Polygon PoS or Base?
- Do you want soulbound NFTs in the demo for Web3 appeal, or keep it hash-only and simpler?
