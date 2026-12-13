// Copie les ABI compilées par Foundry et les adresses du dernier déploiement dans src/contracts/generated.ts.
// Prérequis : `forge build` puis `forge script script/DeployLocal.s.sol --broadcast` dans ../contracts.
import {readFileSync, writeFileSync, existsSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const contracts = join(here, "..", "..", "contracts");
const out = join(here, "..", "src", "contracts", "generated.ts");
const chainId = process.env.CHAIN_ID ?? "31337";

const artifacts = {
  presaleAbi: "Presale.sol/Presale.json",
  tokenAbi: "Token.sol/Token.json",
  usdtAbi: "MockUSDT.sol/MockUSDT.json",
  priceFeedAbi: "Mocks.sol/MockV3Aggregator.json",
};

function fail(message) {
  console.error(`\n[sync-contracts] ${message}\n`);
  process.exit(1);
}

// Sans Foundry (build Vercel, CI), contracts/out n'existe pas : on garde le fichier déjà généré et versionné.
if (!existsSync(join(contracts, "out")) && existsSync(out)) {
  console.log("[sync-contracts] contracts/out absent : src/contracts/generated.ts est conservé tel quel.");
  process.exit(0);
}

const deploymentFile = join(contracts, "deployments", `${chainId}.json`);
if (!existsSync(deploymentFile)) {
  fail(
    `Aucun déploiement trouvé (${deploymentFile}).\n` +
      "Lancez anvil, puis dans contracts/ : forge script script/DeployLocal.s.sol --rpc-url http://127.0.0.1:8545 --broadcast",
  );
}
const deployment = JSON.parse(readFileSync(deploymentFile, "utf8"));

let code = "// Fichier généré par scripts/sync-contracts.mjs — ne pas modifier à la main.\n\n";
code += `export const deployment = ${JSON.stringify(deployment, null, 2)} as const;\n\n`;
for (const [name, path] of Object.entries(artifacts)) {
  const file = join(contracts, "out", path);
  if (!existsSync(file)) fail(`Artefact manquant : ${file}. Lancez « forge build » dans contracts/.`);
  const {abi} = JSON.parse(readFileSync(file, "utf8"));
  code += `export const ${name} = ${JSON.stringify(abi)} as const;\n\n`;
}

writeFileSync(out, code);
console.log(`[sync-contracts] ${Object.keys(artifacts).length} ABI et les adresses du réseau ${chainId} écrites.`);
