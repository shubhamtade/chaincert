const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const { ethers } = hre;
  const [admin] = await ethers.getSigners();
  const net = await ethers.provider.getNetwork();
  const chainId = Number(net.chainId);

  const Factory = await ethers.getContractFactory("ChainCertRegistry");
  const c = await Factory.deploy(admin.address);
  await c.waitForDeployment();
  const receipt = await c.deploymentTransaction().wait();
  const address = await c.getAddress();
  const abi = (await hre.artifacts.readArtifact("ChainCertRegistry")).abi;

  const out = {
    chainId,
    address,
    abi,
    deployBlock: receipt.blockNumber,
    deployedAt: new Date().toISOString(),
  };
  const dir = path.resolve(__dirname, "..", "..", "shared", "deployments");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${chainId}.json`), JSON.stringify(out, null, 2));
  fs.writeFileSync(path.join(dir, "ChainCertRegistry.abi.json"), JSON.stringify(abi, null, 2));
  console.log(`ChainCertRegistry deployed to ${address} (chainId ${chainId}, block ${receipt.blockNumber})`);
  console.log(`Admin: ${admin.address}`);
  console.log(`Wrote ${path.join(dir, chainId + ".json")}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
