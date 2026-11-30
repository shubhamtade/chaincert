try { require("dotenv").config(); } catch (e) { /* dotenv optional */ }
require("@nomicfoundation/hardhat-toolbox");

const networks = {
  localhost: { url: "http://127.0.0.1:8545", chainId: 31337 },
};
if (process.env.AMOY_RPC_URL && process.env.DEPLOYER_KEY) {
  networks.amoy = {
    url: process.env.AMOY_RPC_URL,
    chainId: 80002,
    accounts: [process.env.DEPLOYER_KEY],
  };
}

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: { version: "0.8.24", settings: { optimizer: { enabled: true, runs: 200 } } },
  networks,
  gasReporter: { enabled: !!process.env.REPORT_GAS },
};
