// Compile SangomaSettlement.sol with solc-js (installed at /opt/solc) -> artifacts/SangomaSettlement.json
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';

const require = createRequire('/opt/solc/');
const solc = require('solc');

const root = '/home/agent-devops-engineer/sangoma-contracts';
const source = fs.readFileSync(path.join(root, 'contracts/SangomaSettlement.sol'), 'utf8');

const input = {
  language: 'Solidity',
  sources: { 'SangomaSettlement.sol': { content: source } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: 'cancun',
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } },
  },
};

const out = JSON.parse(solc.compile(JSON.stringify(input)));
const errors = (out.errors || []).filter((e) => e.severity === 'error');
if (errors.length) {
  console.error(errors.map((e) => e.formattedMessage).join('\n'));
  process.exit(1);
}
const c = out.contracts['SangomaSettlement.sol']['SangomaSettlement'];
fs.mkdirSync(path.join(root, 'artifacts'), { recursive: true });
const artifact = { contractName: 'SangomaSettlement', abi: c.abi, bytecode: '0x' + c.evm.bytecode.object };
fs.writeFileSync(path.join(root, 'artifacts/SangomaSettlement.json'), JSON.stringify(artifact, null, 2));
console.log('compiled: abi entries', c.abi.length, 'bytecode bytes', c.evm.bytecode.object.length / 2);
