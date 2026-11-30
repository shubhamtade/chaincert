const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");

const S = { NotFound: 0, Valid: 1, Revoked: 2, Expired: 3, Mismatch: 4, IssuerInactive: 5 };
const id = (s) => ethers.id(s);
const CERT = id("cert-1");
const DATA = id("data-1");
const FILE = id("file-1");
const CID = "bafkreitestcid";

async function deploy() {
  const [admin, issuer, issuer2, other, pauser, extra] = await ethers.getSigners();
  const reg = await (await ethers.getContractFactory("ChainCertRegistry")).deploy(admin.address);
  await reg.addIssuer(issuer.address, "Uni A", "bafymeta");
  await reg.addIssuer(issuer2.address, "Uni B", "");
  return { reg, admin, issuer, issuer2, other, pauser, extra };
}

async function issued() {
  const f = await deploy();
  await f.reg.connect(f.issuer).issue(CERT, DATA, FILE, 0, CID);
  return f;
}

describe("ChainCertRegistry", () => {
  describe("roles", () => {
    it("admin has admin and pauser roles", async () => {
      const { reg, admin } = await loadFixture(deploy);
      expect(await reg.hasRole(await reg.DEFAULT_ADMIN_ROLE(), admin.address)).to.equal(true);
      expect(await reg.hasRole(await reg.PAUSER_ROLE(), admin.address)).to.equal(true);
    });
    it("admin adds issuer, stores profile, emits event", async () => {
      const { reg, other } = await loadFixture(deploy);
      await expect(reg.addIssuer(other.address, "X", "cid"))
        .to.emit(reg, "IssuerAdded").withArgs(other.address, "X", "cid");
      const i = await reg.issuers(other.address);
      expect(i.name).to.equal("X");
      expect(i.metaCid).to.equal("cid");
      expect(i.active).to.equal(true);
      expect(await reg.hasRole(await reg.ISSUER_ROLE(), other.address)).to.equal(true);
    });
    it("non-admin cannot add or remove issuers", async () => {
      const { reg, other, issuer } = await loadFixture(deploy);
      await expect(reg.connect(other).addIssuer(other.address, "X", ""))
        .to.be.revertedWithCustomError(reg, "AccessControlUnauthorizedAccount");
      await expect(reg.connect(other).removeIssuer(issuer.address))
        .to.be.revertedWithCustomError(reg, "AccessControlUnauthorizedAccount");
    });
    it("addIssuer rejects zero address and empty name", async () => {
      const { reg, extra } = await loadFixture(deploy);
      await expect(reg.addIssuer(ethers.ZeroAddress, "X", "")).to.be.revertedWithCustomError(reg, "InvalidInput");
      await expect(reg.addIssuer(extra.address, "", "")).to.be.revertedWithCustomError(reg, "InvalidInput");
    });
    it("removeIssuer revokes role, marks inactive, emits", async () => {
      const { reg, issuer } = await loadFixture(deploy);
      await expect(reg.removeIssuer(issuer.address)).to.emit(reg, "IssuerRemoved").withArgs(issuer.address);
      expect((await reg.issuers(issuer.address)).active).to.equal(false);
      expect(await reg.hasRole(await reg.ISSUER_ROLE(), issuer.address)).to.equal(false);
    });
    it("non-issuer cannot issue", async () => {
      const { reg, other } = await loadFixture(deploy);
      await expect(reg.connect(other).issue(CERT, DATA, FILE, 0, CID))
        .to.be.revertedWithCustomError(reg, "AccessControlUnauthorizedAccount");
    });
    it("removed issuer cannot issue", async () => {
      const { reg, issuer } = await loadFixture(deploy);
      await reg.removeIssuer(issuer.address);
      await expect(reg.connect(issuer).issue(CERT, DATA, FILE, 0, CID))
        .to.be.revertedWithCustomError(reg, "AccessControlUnauthorizedAccount");
    });
  });

  describe("issue", () => {
    it("stores all fields and emits event", async () => {
      const { reg, issuer } = await loadFixture(deploy);
      const exp = (await time.latest()) + 1000;
      await expect(reg.connect(issuer).issue(CERT, DATA, FILE, exp, CID))
        .to.emit(reg, "CertificateIssued").withArgs(CERT, issuer.address, DATA, FILE, CID, exp);
      const c = await reg.getCertificate(CERT);
      expect(c.dataHash).to.equal(DATA);
      expect(c.fileHash).to.equal(FILE);
      expect(c.issuer).to.equal(issuer.address);
      expect(c.issuedAt).to.equal(await time.latest());
      expect(c.expiresAt).to.equal(exp);
      expect(c.revokedAt).to.equal(0);
      expect(c.revokeReason).to.equal(0);
      expect(c.cid).to.equal(CID);
      expect(await reg.totalIssued()).to.equal(1);
    });
    it("reverts on duplicate id", async () => {
      const { reg, issuer, issuer2 } = await loadFixture(deploy);
      await reg.connect(issuer).issue(CERT, DATA, FILE, 0, CID);
      await expect(reg.connect(issuer).issue(CERT, DATA, FILE, 0, CID))
        .to.be.revertedWithCustomError(reg, "AlreadyExists").withArgs(CERT);
      await expect(reg.connect(issuer2).issue(CERT, DATA, FILE, 0, CID))
        .to.be.revertedWithCustomError(reg, "AlreadyExists");
    });
    it("reverts on zero certId or zero dataHash", async () => {
      const { reg, issuer } = await loadFixture(deploy);
      await expect(reg.connect(issuer).issue(ethers.ZeroHash, DATA, FILE, 0, CID)).to.be.revertedWithCustomError(reg, "InvalidInput");
      await expect(reg.connect(issuer).issue(CERT, ethers.ZeroHash, FILE, 0, CID)).to.be.revertedWithCustomError(reg, "InvalidInput");
    });
    it("reverts on past expiry", async () => {
      const { reg, issuer } = await loadFixture(deploy);
      const past = (await time.latest()) - 10;
      await expect(reg.connect(issuer).issue(CERT, DATA, FILE, past, CID)).to.be.revertedWithCustomError(reg, "InvalidInput");
    });
    it("reverts when paused", async () => {
      const { reg, issuer } = await loadFixture(deploy);
      await reg.pause();
      await expect(reg.connect(issuer).issue(CERT, DATA, FILE, 0, CID)).to.be.revertedWithCustomError(reg, "EnforcedPause");
    });
  });

  describe("revoke", () => {
    it("original issuer revokes, event emitted, fields set", async () => {
      const { reg, issuer } = await loadFixture(issued);
      const tx = await reg.connect(issuer).revoke(CERT, 4);
      const ts = await time.latest();
      await expect(tx).to.emit(reg, "CertificateRevoked").withArgs(CERT, issuer.address, 4, ts);
      const c = await reg.getCertificate(CERT);
      expect(c.revokedAt).to.equal(ts);
      expect(c.revokeReason).to.equal(4);
    });
    it("only the original issuer can revoke", async () => {
      const { reg, issuer2, other, admin } = await loadFixture(issued);
      await expect(reg.connect(issuer2).revoke(CERT, 1)).to.be.revertedWithCustomError(reg, "NotOriginalIssuer");
      await expect(reg.connect(other).revoke(CERT, 1)).to.be.revertedWithCustomError(reg, "NotOriginalIssuer");
      await expect(reg.connect(admin).revoke(CERT, 1)).to.be.revertedWithCustomError(reg, "NotOriginalIssuer");
    });
    it("cannot revoke twice", async () => {
      const { reg, issuer } = await loadFixture(issued);
      await reg.connect(issuer).revoke(CERT, 1);
      await expect(reg.connect(issuer).revoke(CERT, 2)).to.be.revertedWithCustomError(reg, "AlreadyRevoked");
    });
    it("rejects invalid reasons", async () => {
      const { reg, issuer } = await loadFixture(issued);
      await expect(reg.connect(issuer).revoke(CERT, 0)).to.be.revertedWithCustomError(reg, "InvalidInput");
      await expect(reg.connect(issuer).revoke(CERT, 6)).to.be.revertedWithCustomError(reg, "InvalidInput");
    });
    it("unknown cert reverts NotFound", async () => {
      const { reg, issuer } = await loadFixture(issued);
      await expect(reg.connect(issuer).revoke(id("nope"), 1)).to.be.revertedWithCustomError(reg, "NotFound");
    });
    it("reverts when paused", async () => {
      const { reg, issuer } = await loadFixture(issued);
      await reg.pause();
      await expect(reg.connect(issuer).revoke(CERT, 1)).to.be.revertedWithCustomError(reg, "EnforcedPause");
    });
  });

  describe("verify", () => {
    it("NotFound", async () => {
      const { reg } = await loadFixture(deploy);
      expect(await reg.verify(CERT, DATA)).to.equal(S.NotFound);
      expect(await reg.verifyFile(CERT, FILE)).to.equal(S.NotFound);
    });
    it("Valid", async () => {
      const { reg } = await loadFixture(issued);
      expect(await reg.verify(CERT, DATA)).to.equal(S.Valid);
      expect(await reg.verifyFile(CERT, FILE)).to.equal(S.Valid);
    });
    it("Mismatch", async () => {
      const { reg } = await loadFixture(issued);
      expect(await reg.verify(CERT, id("x"))).to.equal(S.Mismatch);
      expect(await reg.verifyFile(CERT, id("x"))).to.equal(S.Mismatch);
    });
    it("Revoked", async () => {
      const { reg, issuer } = await loadFixture(issued);
      await reg.connect(issuer).revoke(CERT, 2);
      expect(await reg.verify(CERT, DATA)).to.equal(S.Revoked);
      expect(await reg.verifyFile(CERT, FILE)).to.equal(S.Revoked);
    });
    it("Expired after time passes", async () => {
      const { reg, issuer } = await loadFixture(deploy);
      const exp = (await time.latest()) + 100;
      await reg.connect(issuer).issue(CERT, DATA, FILE, exp, CID);
      expect(await reg.verify(CERT, DATA)).to.equal(S.Valid);
      await time.increase(200);
      expect(await reg.verify(CERT, DATA)).to.equal(S.Expired);
      expect(await reg.verifyFile(CERT, FILE)).to.equal(S.Expired);
    });
    it("IssuerInactive after issuer removed; certificate stays readable", async () => {
      const { reg, issuer } = await loadFixture(issued);
      await reg.removeIssuer(issuer.address);
      expect(await reg.verify(CERT, DATA)).to.equal(S.IssuerInactive);
      expect(await reg.verifyFile(CERT, FILE)).to.equal(S.IssuerInactive);
      expect((await reg.getCertificate(CERT)).issuer).to.equal(issuer.address);
    });
    it("verification still works while paused", async () => {
      const { reg } = await loadFixture(issued);
      await reg.pause();
      expect(await reg.verify(CERT, DATA)).to.equal(S.Valid);
    });
  });

  describe("pause", () => {
    it("pauser can pause and unpause; issuing resumes", async () => {
      const { reg, issuer } = await loadFixture(deploy);
      await reg.pause();
      expect(await reg.paused()).to.equal(true);
      await reg.unpause();
      expect(await reg.paused()).to.equal(false);
      await reg.connect(issuer).issue(CERT, DATA, FILE, 0, CID);
    });
    it("non-pauser cannot pause or unpause", async () => {
      const { reg, other } = await loadFixture(deploy);
      await expect(reg.connect(other).pause()).to.be.revertedWithCustomError(reg, "AccessControlUnauthorizedAccount");
      await reg.pause();
      await expect(reg.connect(other).unpause()).to.be.revertedWithCustomError(reg, "AccessControlUnauthorizedAccount");
    });
    it("admin can grant PAUSER_ROLE to another account", async () => {
      const { reg, pauser } = await loadFixture(deploy);
      await reg.grantRole(await reg.PAUSER_ROLE(), pauser.address);
      await reg.connect(pauser).pause();
      expect(await reg.paused()).to.equal(true);
    });
  });

  describe("getCertificate", () => {
    it("returns empty struct for unknown id", async () => {
      const { reg } = await loadFixture(deploy);
      const c = await reg.getCertificate(id("none"));
      expect(c.issuer).to.equal(ethers.ZeroAddress);
      expect(c.dataHash).to.equal(ethers.ZeroHash);
      expect(c.cid).to.equal("");
    });
  });
});
