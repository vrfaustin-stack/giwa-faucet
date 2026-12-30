import {
  createPublicClient,
  http,
  parseUnits,
  formatUnits,
  encodeFunctionData,
  type Address,
  type Hex,
} from 'viem';
import {
  AmmoraV4LaunchCurveClient,
  buildCreateAmmoraV4Config,
  buildCreateAmmoraV4Launch,
  classifyAmmoraV4ExactInputFill,
} from '@ammora-protocol/sdk';
import {
  giwaSepolia,
  PINNED_GIWA_V4_DEPLOYMENT,
  APPROVED_FEE_PRESETS,
  type FeePreset,
} from '../config/ammora';

export const publicClient = createPublicClient({
  chain: giwaSepolia,
  transport: http(),
});

export interface TransactionPlan {
  id: string;
  actionType: 'CREATE_CONFIG' | 'CREATE_TOKEN' | 'CURVE_BUY' | 'CURVE_SELL' | 'GRADUATE_POOL' | 'CLAIM_FEES';
  summary: string;
  to: Address;
  data: Hex;
  value: bigint;
  expectedInputFormatted: string;
  expectedOutputFormatted: string;
  expectedFeesFormatted: string;
  minimumReceivedFormatted?: string;
  warnings: string[];
  approvalRequired?: {
    token: Address;
    spender: Address;
    amountRaw: bigint;
  };
}

export async function resolveApprovedFeePreset(
  preferredPercent: number,
  onChainSupportedBps?: number[]
): Promise<{
  isPreferredSupported: boolean;
  activePreset: FeePreset;
  supportedPresets: FeePreset[];
}> {
  const supportedPresets = onChainSupportedBps
    ? APPROVED_FEE_PRESETS.filter((p) => onChainSupportedBps.includes(p.ownerFeeBps))
    : APPROVED_FEE_PRESETS;

  const preferredMatch = supportedPresets.find(
    (p) => Math.abs(p.ownerFeePercent - preferredPercent) < 0.0001
  );

  return {
    isPreferredSupported: Boolean(preferredMatch),
    activePreset: preferredMatch ?? supportedPresets[0],
    supportedPresets,
  };
}

export async function planConfigRegistration(params: {
  operatorAddress: Address;
  feePreset: FeePreset;
  graduationTargetEth: string;
}): Promise<TransactionPlan> {
  const targetQuoteRaw = parseUnits(params.graduationTargetEth, 18);
  const totalSupplyRaw = parseUnits('1000000000', 18);
  const curveSaleSupplyRaw = parseUnits('800000000', 18);

  const unsignedTx = await buildCreateAmmoraV4Config({
    chainId: PINNED_GIWA_V4_DEPLOYMENT.chainId,
    registry: PINNED_GIWA_V4_DEPLOYMENT.contracts.configRegistry,
    factory: PINNED_GIWA_V4_DEPLOYMENT.contracts.factory,
    feePolicy: PINNED_GIWA_V4_DEPLOYMENT.contracts.feePolicy,
    graduationAdapter: PINNED_GIWA_V4_DEPLOYMENT.contracts.graduationAdapter,
    owner: params.operatorAddress,
    partnerRecipient: params.operatorAddress,
    leftoverReceiver: params.operatorAddress,
    quoteAsset: PINNED_GIWA_V4_DEPLOYMENT.contracts.weth,
    totalSupply: totalSupplyRaw,
    curveTokens: curveSaleSupplyRaw,
    graduationQuoteTarget: targetQuoteRaw,
    ownerFeeBps: params.feePreset.ownerFeeBps,
    creatorShareOfNonProtocolBps: params.feePreset.creatorShareOfNonProtocolBps,
  });

  return {
    id: `config-${Date.now()}`,
    actionType: 'CREATE_CONFIG',
    summary: `Enregistrer Config GIWA PUMP (${params.feePreset.label})`,
    to: unsignedTx.to,
    data: unsignedTx.data,
    value: unsignedTx.value ?? 0n,
    expectedInputFormatted: '0 ETH (Gaz uniquement)',
    expectedOutputFormatted: 'Config ID et Hash de politique on-chain',
    expectedFeesFormatted: `Owner Fee: ${params.feePreset.ownerFeePercent}% + Protocole: ${params.feePreset.protocolFeeBps / 100}%`,
    warnings: [
      '200M jetons restent réservés hors courbe pour créer le pool ARL à la graduation.',
    ],
  };
}

export async function planTokenCreation(params: {
  creatorAddress: Address;
  configId: bigint;
  name: string;
  symbol: string;
  metadataUri: string;
}): Promise<TransactionPlan> {
  const unsignedTx = await buildCreateAmmoraV4Launch({
    chainId: PINNED_GIWA_V4_DEPLOYMENT.chainId,
    factory: PINNED_GIWA_V4_DEPLOYMENT.contracts.factory,
    creator: params.creatorAddress,
    configId: params.configId,
    name: params.name,
    symbol: params.symbol,
    metadataURI: params.metadataUri,
  });

  const creationFeeEth = formatUnits(unsignedTx.value ?? 0n, 18);

  return {
    id: `launch-${Date.now()}`,
    actionType: 'CREATE_TOKEN',
    summary: `Lancer ${params.name} ($${params.symbol}) sur la courbe ALC`,
    to: unsignedTx.to,
    data: unsignedTx.data,
    value: unsignedTx.value ?? 0n,
    expectedInputFormatted: `${creationFeeEth} ETH frais de création`,
    expectedOutputFormatted: `Nouveau ERC-20 ($${params.symbol}) + Contrat ALC`,
    expectedFeesFormatted: `${creationFeeEth} ETH + Gaz réseau`,
    warnings: [
      'Votre portefeuille est enregistré comme créateur du jeton pour les frais.',
    ],
  };
}

export async function planCurveTrade(params: {
  curveAddress: Address;
  tokenAddress: Address;
  traderAddress: Address;
  side: 'BUY' | 'SELL';
  amountDecimal: string;
  slippageBps: number;
  feePreset: FeePreset;
}): Promise<TransactionPlan> {
  const blockNumber = await publicClient.getBlockNumber();
  const curveClient = new AmmoraV4LaunchCurveClient({
    publicClient,
    curveAddress: params.curveAddress,
  });

  const isSell = params.side === 'SELL';
  const amountInRaw = parseUnits(params.amountDecimal, 18);

  const quote = await curveClient.quoteExactInputAtBlock(amountInRaw, isSell, blockNumber);
  const fill = classifyAmmoraV4ExactInputFill(quote, isSell);

  const warnings: string[] = [];
  if (!isSell && fill.wouldLeaveTerminalDust) {
    warnings.push(
      'ALERTE POUSSIÈRE TERMINALE : Ce montant laisse un reliquat inutilisable. Modifiez le montant.'
    );
  }
  if (!isSell && fill.allowPartialFill) {
    warnings.push(
      'LIMITE DE GRADUATION : Cet achat complète la courbe ! Le surplus WETH sera remboursé.'
    );
  }

  const deadline = BigInt(Math.floor(Date.now() / 1000) + 1200);
  const plan = await curveClient.planSwapExactInput({
    includedAmountIn: amountInRaw,
    baseForQuote: isSell,
    allowPartialFill: fill.allowPartialFill,
    slippageBps: params.slippageBps,
    recipient: params.traderAddress,
    deadline,
  });

  const feeRatePercent = (params.feePreset.ownerFeeBps + params.feePreset.protocolFeeBps) / 100;
  const estimatedFeeAmount = (Number(params.amountDecimal) * feeRatePercent) / 100;

  return {
    id: `trade-${Date.now()}`,
    actionType: isSell ? 'CURVE_SELL' : 'CURVE_BUY',
    summary: isSell
      ? `Vendre ${params.amountDecimal} Jetons contre WETH`
      : `Acheter des Jetons avec ${params.amountDecimal} WETH`,
    to: plan.to,
    data: plan.data,
    value: plan.value ?? 0n,
    expectedInputFormatted: `${params.amountDecimal} ${isSell ? 'TOKEN' : 'WETH'}`,
    expectedOutputFormatted: `${formatUnits(quote.amountOut, 18)} ${isSell ? 'WETH' : 'TOKEN'}`,
    minimumReceivedFormatted: `${formatUnits(plan.minimumAmountOut, 18)} ${isSell ? 'WETH' : 'TOKEN'}`,
    expectedFeesFormatted: `~${estimatedFeeAmount.toFixed(6)} ${isSell ? 'TOKEN' : 'WETH'} (${feeRatePercent}% frais totaux)`,
    warnings,
    approvalRequired: {
      token: isSell ? params.tokenAddress : PINNED_GIWA_V4_DEPLOYMENT.contracts.weth,
      spender: params.curveAddress,
      amountRaw: amountInRaw,
    },
  };
}

export async function getCurveGraduationStatus(curveAddress: Address) {
  const blockNumber = await publicClient.getBlockNumber();
  const curveClient = new AmmoraV4LaunchCurveClient({
    publicClient,
    curveAddress,
  });

  const state = await curveClient.getCurveStateAtBlock(blockNumber);
  const progressPct =
    state.graduationQuoteTarget > 0n
      ? Number((state.quoteReserve * 10000n) / state.graduationQuoteTarget) / 100
      : 0;

  return {
    status: state.status,
    quoteReserveEth: formatUnits(state.quoteReserve, 18),
    targetReserveEth: formatUnits(state.graduationQuoteTarget, 18),
    progressPercent: Math.min(100, progressPct),
    canonicalPool: state.canonicalPool,
  };
}

export async function planCurveGraduation(curveAddress: Address): Promise<TransactionPlan> {
  const blockNumber = await publicClient.getBlockNumber();
  const curveClient = new AmmoraV4LaunchCurveClient({
    publicClient,
    curveAddress,
  });

  const migratePlan = await curveClient.planMigrateAtBlock(blockNumber);

  return {
    id: `graduate-${Date.now()}`,
    actionType: 'GRADUATE_POOL',
    summary: 'Graduer la courbe vers Pool Ammora Range Liquidity (ARL)',
    to: migratePlan.to,
    data: migratePlan.data,
    value: migratePlan.value ?? 0n,
    expectedInputFormatted: 'Réserve WETH + Liquidité de base réservée',
    expectedOutputFormatted: 'Pool ARL canonique + Positions LP NFT',
    expectedFeesFormatted: 'Gaz réseau uniquement',
    warnings: ['Vérifiez que le dernier achat est confirmé avant de migrer.'],
  };
}

const feeVaultAbi = [
  {
    name: 'claimable',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'recipient', type: 'address' },
      { name: 'token', type: 'address' },
    ],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    name: 'claim',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'token', type: 'address' }],
    outputs: [{ name: 'amount', type: 'uint256' }],
  },
] as const;

export async function getClaimableFees(
  feeVaultAddress: Address,
  recipientAddress: Address
): Promise<string> {
  const rawBalance = await publicClient.readContract({
    address: feeVaultAddress,
    abi: feeVaultAbi,
    functionName: 'claimable',
    args: [recipientAddress, PINNED_GIWA_V4_DEPLOYMENT.contracts.weth],
  });
  return formatUnits(rawBalance, 18);
}

export async function planFeeClaim(
  feeVaultAddress: Address,
  claimableFormatted: string
): Promise<TransactionPlan> {
  const data = encodeFunctionData({
    abi: feeVaultAbi,
    functionName: 'claim',
    args: [PINNED_GIWA_V4_DEPLOYMENT.contracts.weth],
  });

  return {
    id: `claim-${Date.now()}`,
    actionType: 'CLAIM_FEES',
    summary: `Réclamer ${claimableFormatted} WETH depuis le FeeVault`,
    to: feeVaultAddress,
    data,
    value: 0n,
    expectedInputFormatted: '0 ETH (Gaz uniquement)',
    expectedOutputFormatted: `${claimableFormatted} WETH vers votre portefeuille`,
    expectedFeesFormatted: 'Gaz réseau uniquement',
    warnings: [],
  };
}
