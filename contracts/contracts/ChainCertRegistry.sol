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
