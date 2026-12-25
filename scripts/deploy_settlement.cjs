// Deploy SangomaSettlement to Polygon Amoy and settle a real 2-trade test batch.
const fs = require('fs');
const path = require('path');

const SVC = '/home/agent-devops-engineer/onchain-data-service';
const ethers = require(path.join(SVC, 'node_modules/ethers'));

const root = '/home/agent-devops-engineer/sangoma-contracts';
const envText = fs.readFileSync(path.join(root, '.env'), 'utf8');
const env = Object.fromEntries(
  envText.split('\n').filter((l) => l.includes('=')).map((l) => {
    const i = l.indexOf('=');
    return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
  })
);

const RPC = 'https://polygon-amoy-bor-rpc.publicnode.com';
const artifact = JSON.parse(fs.readFileSync(path.join(root, 'artifacts/SangomaSettlement.json'), 'utf8'));
const deployments = JSON.parse(fs.readFileSync('/home/team/shared/smart_contracts/deployments.json', 'utf8'));
const marketIds = Object.keys(deployments.factoryDeployment.markets);

(async () => {
  const provider = new ethers.JsonRpcProvider(RPC, 80002, { staticNetwork: true });
  const wallet = new ethers.Wallet(env.PRIVATE_KEY, provider);
  const bal = await provider.getBalance(wallet.address);
  console.log('deployer', wallet.address, 'balance POL', ethers.formatEther(bal));
  console.log('nonce', await provider.getTransactionCount(wallet.address));

  // 1. deploy
  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, wallet);
  const contract = await factory.deploy({ gasLimit: 1500000n });
  const deployTx = await contract.deploymentTransaction();
  console.log('deploy tx', deployTx.hash);
  const deployReceipt = await deployTx.wait(1);
  const address = await contract.getAddress();
  console.log('deployed', address, 'block', deployReceipt.blockNumber, 'status', deployReceipt.status);

  // 2. real 2-trade test batch
  const batchId = ethers.keccak256(ethers.toUtf8Bytes('sangoma-settlement-test-batch-1'));
  const buyer = '0x1111111111111111111111111111111111111111';
  const seller = '0x2222222222222222222222222222222222222222';
  const trades = [
    { marketId: marketIds[0], buyer, seller, priceMicro: 620000n, sizeMicro: 10000000n, feeMicro: 6200n },
    { marketId: marketIds[1] || marketIds[0], buyer: seller, seller: buyer, priceMicro: 485000n, sizeMicro: 25000000n, feeMicro: 12125n },
  ];
  const settleTx = await contract.settleBatch(batchId, trades, { gasLimit: 600000n });
  console.log('settle tx', settleTx.hash);
  const settleReceipt = await settleTx.wait(1);
  console.log('settle status', settleReceipt.status, 'block', settleReceipt.blockNumber, 'gasUsed', settleReceipt.gasUsed.toString());

  const parsed = settleReceipt.logs.map((l) => {
    try { return contract.interface.parseLog(l); } catch { return null; }
  }).filter(Boolean);
  const events = parsed.map((p) => ({
    name: p.name,
    args: p.name === 'TradeSettled'
      ? { batchId: p.args[0], index: Number(p.args[1]), marketId: p.args[2], buyer: p.args[3], seller: p.args[4], priceMicro: p.args[5].toString(), sizeMicro: p.args[6].toString(), feeMicro: p.args[7].toString() }
      : { batchId: p.args[0], count: Number(p.args[1]) },
  }));
  console.log('events', JSON.stringify(events, null, 2));

  // 3. duplicate batchId must revert
  let duplicateReverted = false, dupReason = '';
  try {
    await contract.settleBatch.staticCall(batchId, trades);
  } catch (e) {
    duplicateReverted = true;
    dupReason = (e.shortMessage || e.message || '').slice(0, 200);
  }
  console.log('duplicate batchId reverted:', duplicateReverted, dupReason);

  // 4. non-owner must revert
  let nonOwnerReverted = false;
  try {
    const other = ethers.Wallet.createRandom().connect(provider);
    const c2 = contract.connect(other);
    await c2.settleBatch.staticCall(ethers.keccak256(ethers.toUtf8Bytes('x')), trades, { from: other.address });
  } catch (e) {
    nonOwnerReverted = true;
    console.log('non-owner reason', (e.shortMessage || e.message || '').slice(0, 200));
  }
  console.log('non-owner reverted:', nonOwnerReverted);

  const batchCount = await contract.batchCount();
  const owner = await contract.owner();
  console.log('on-chain batchCount', batchCount.toString(), 'owner', owner);

  const out = {
    address,
    deployTxHash: deployTx.hash,
    deployBlock: deployReceipt.blockNumber,
    chainId: 80002,
    deployer: wallet.address,
    owner,
    testBatch: {
      batchId,
      txHash: settleTx.hash,
      blockNumber: settleReceipt.blockNumber,
      gasUsed: settleReceipt.gasUsed.toString(),
      tradeCount: trades.length,
      trades: trades.map((t) => ({ ...t, priceMicro: t.priceMicro.toString(), sizeMicro: t.sizeMicro.toString(), feeMicro: t.feeMicro.toString() })),
      events,
      duplicateBatchIdReverted: duplicateReverted,
      duplicateRevertReason: dupReason,
    },
    batchCount: batchCount.toString(),
    abi: artifact.abi,
  };
  fs.writeFileSync(path.join(root, 'artifacts/settlement-deployment.json'), JSON.stringify(out, null, 2));
  console.log('WROTE artifacts/settlement-deployment.json');
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
