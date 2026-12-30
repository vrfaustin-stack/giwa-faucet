import React, { useState, useEffect } from 'react';
import {
  createWalletClient,
  custom,
  erc20Abi,
  type Address,
} from 'viem';
import {
  giwaSepolia,
  PINNED_GIWA_V4_DEPLOYMENT,
  PROJECT_PREFERENCES,
  type FeePreset,
} from './config/ammora';
import {
  publicClient,
  resolveApprovedFeePreset,
  planConfigRegistration,
  planTokenCreation,
  planCurveTrade,
  getCurveGraduationStatus,
  planCurveGraduation,
  getClaimableFees,
  planFeeClaim,
  type TransactionPlan,
} from './services/ammoraLaunchpad';

export default function App() {
  const [account, setAccount] = useState<Address | null>(null);
  const [chainError, setChainError] = useState<string | null>(null);

  const [isPreferredFeeSupported, setIsPreferredFeeSupported] = useState<boolean>(true);
  const [supportedPresets, setSupportedPresets] = useState<FeePreset[]>([]);
  const [selectedPreset, setSelectedPreset] = useState<FeePreset | null>(null);

  const [configId, setConfigId] = useState<string>('1');
  const [tokenName, setTokenName] = useState<string>('');
  const [tokenSymbol, setTokenSymbol] = useState<string>('');
  const [metadataUri, setMetadataUri] = useState<string>('ipfs://bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku');

  const [activeCurve, setActiveCurve] = useState<string>('');
  const [activeToken, setActiveToken] = useState<string>('');
  const [feeVaultAddr, setFeeVaultAddr] = useState<string>(PINNED_GIWA_V4_DEPLOYMENT.contracts.feePolicy);
  const [tradeSide, setTradeSide] = useState<'BUY' | 'SELL'>('BUY');
  const [tradeAmount, setTradeAmount] = useState<string>('0.05');

  const [gradStatus, setGradStatus] = useState<{
    status: number;
    quoteReserveEth: string;
    targetReserveEth: string;
    progressPercent: number;
    canonicalPool?: Address;
  } | null>(null);

  const [pendingPlan, setPendingPlan] = useState<TransactionPlan | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');

  useEffect(() => {
    resolveApprovedFeePreset(PROJECT_PREFERENCES.preferredOwnerFeePercent).then((res) => {
      setIsPreferredFeeSupported(res.isPreferredSupported);
      setSupportedPresets(res.supportedPresets);
      setSelectedPreset(res.activePreset);
    });
  }, []);

  useEffect(() => {
    if (!activeCurve || !activeCurve.startsWith('0x') || activeCurve.length !== 42) return;
    getCurveGraduationStatus(activeCurve as Address)
      .then(setGradStatus)
      .catch(() => setGradStatus(null));
  }, [activeCurve, txHash]);

  async function connectWallet() {
    if (!(window as any).ethereum) {
      setChainError('Aucun portefeuille détecté. Ouvrez ce site dans MetaMask ou Rabby.');
      return;
    }
    try {
      const walletClient = createWalletClient({
        chain: giwaSepolia,
        transport: custom((window as any).ethereum),
      });
      const [addr] = await walletClient.requestAddresses();
      await walletClient.switchChain({ id: giwaSepolia.id });
      setAccount(addr);
      setChainError(null);
    } catch (err: any) {
      setChainError(err.message || 'Erreur de connexion à GIWA Sepolia (91342).');
    }
  }

  async function executeConfirmedPlan() {
    if (!pendingPlan || !account) return;
    setStatusMessage('Préparation de la signature...');
    try {
      const walletClient = createWalletClient({
        account,
        chain: giwaSepolia,
        transport: custom((window as any).ethereum),
      });

      if (pendingPlan.approvalRequired) {
        const { token, spender, amountRaw } = pendingPlan.approvalRequired;
        const currentAllowance = await publicClient.readContract({
          address: token,
          abi: erc20Abi,
          functionName: 'allowance',
          args: [account, spender],
        });

        if (currentAllowance < amountRaw) {
          setStatusMessage('Approbation ERC-20 requise...');
          const approveHash = await walletClient.writeContract({
            address: token,
            abi: erc20Abi,
            functionName: 'approve',
            args: [spender, amountRaw],
          });
          await publicClient.waitForTransactionReceipt({ hash: approveHash });
        }
      }

      setStatusMessage('En attente de votre signature...');
      const hash = await walletClient.sendTransaction({
        to: pendingPlan.to,
        data: pendingPlan.data,
        value: pendingPlan.value,
      });

      setTxHash(hash);
      setStatusMessage(`Transaction envoyée ! Hash : ${hash}`);
      setPendingPlan(null);
    } catch (err: any) {
      setStatusMessage(`Transaction annulée ou échouée : ${err.shortMessage || err.message}`);
    }
  }

  return (
    <div style={{ maxWidth: 920, margin: '0 auto', padding: 16, fontFamily: 'system-ui, sans-serif' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #ddd', paddingBottom: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>{PROJECT_PREFERENCES.name}</h1>
          <small>GIWA Sepolia (ID: {PINNED_GIWA_V4_DEPLOYMENT.chainId})</small>
        </div>
        <button onClick={connectWallet} style={{ padding: '10px 14px', fontWeight: 600 }}>
          {account ? `${account.slice(0, 6)}...${account.slice(-4)}` : 'Connecter Wallet'}
        </button>
      </header>

      {chainError && <p style={{ color: 'crimson' }}>{chainError}</p>}

      <section style={{ marginTop: 16, padding: 14, background: '#f8fafc', borderRadius: 8 }}>
        <h3 style={{ marginTop: 0 }}>Configuration des frais</h3>
        <p style={{ margin: '4px 0 12px', fontSize: 14 }}>
          Frais préférés : <strong>{PROJECT_PREFERENCES.preferredOwnerFeePercent}%</strong>{' '}
          {isPreferredFeeSupported ? (
            <span style={{ color: 'green' }}>(Approuvé)</span>
          ) : (
            <span style={{ color: 'darkorange' }}>(Non supporté — choisissez un preset)</span>
          )}
        </p>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {supportedPresets.map((preset) => (
            <button
              key={preset.id}
              onClick={() => setSelectedPreset(preset)}
              style={{
                padding: '8px 10px',
                border: selectedPreset?.id === preset.id ? '2px solid #2563eb' : '1px solid #cbd5e1',
                background: selectedPreset?.id === preset.id ? '#eff6ff' : '#fff',
                borderRadius: 6,
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {account && selectedPreset && (
          <div style={{ marginTop: 12 }}>
            <button
              onClick={async () => {
                const plan = await planConfigRegistration({
                  operatorAddress: account,
                  feePreset: selectedPreset,
                  graduationTargetEth: '4.0',
                });
                setPendingPlan(plan);
              }}
            >
              Prévisualiser l'enregistrement Config
            </button>
          </div>
        )}
      </section>

      <section style={{ marginTop: 16, padding: 14, border: '1px solid #e2e8f0', borderRadius: 8 }}>
        <h3 style={{ marginTop: 0 }}>1. Créer un jeton (ALC)</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 10 }}>
          <input placeholder="Config ID (ex: 1)" value={configId} onChange={(e) => setConfigId(e.target.value)} />
          <input placeholder="Nom du jeton (ex: Giwa Cat)" value={tokenName} onChange={(e) => setTokenName(e.target.value)} />
          <input placeholder="Symbole (ex: GCAT)" value={tokenSymbol} onChange={(e) => setTokenSymbol(e.target.value)} />
          <input placeholder="Metadata URI (ipfs://...)" value={metadataUri} onChange={(e) => setMetadataUri(e.target.value)} />
        </div>
        <button
          disabled={!account || !tokenName || !tokenSymbol}
          style={{ marginTop: 12 }}
          onClick={async () => {
            if (!account) return;
            const plan = await planTokenCreation({
              creatorAddress: account,
              configId: BigInt(configId),
              name: tokenName,
              symbol: tokenSymbol,
              metadataUri,
            });
            setPendingPlan(plan);
          }}
        >
          Prévisualiser la création du jeton
        </button>
      </section>

      <section style={{ marginTop: 16, padding: 14, border: '1px solid #e2e8f0', borderRadius: 8 }}>
        <h3 style={{ marginTop: 0 }}>2. Achat / Vente &amp; Graduation</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 10, marginBottom: 12 }}>
          <input placeholder="Adresse Courbe ALC (0x...)" value={activeCurve} onChange={(e) => setActiveCurve(e.target.value)} />
          <input placeholder="Adresse Jeton (0x...)" value={activeToken} onChange={(e) => setActiveToken(e.target.value)} />
        </div>

        {gradStatus && (
          <div style={{ padding: 12, background: '#f1f5f9', borderRadius: 6, marginBottom: 12 }}>
            <div style={{ fontSize: 14 }}>
              <strong>
                Statut :{' '}
                {gradStatus.status === 1
                  ? 'Courbe Active'
                  : gradStatus.status === 2
                  ? 'Prêt à migrer (Objectif atteint)'
                  : 'Gradué vers Pool ARL'}
              </strong>{' '}
              ({gradStatus.quoteReserveEth} / {gradStatus.targetReserveEth} WETH — {gradStatus.progressPercent.toFixed(1)}%)
            </div>
            <div style={{ height: 10, background: '#cbd5e1', borderRadius: 5, marginTop: 8 }}>
              <div
                style={{
                  width: `${gradStatus.progressPercent}%`,
                  height: '100%',
                  background: gradStatus.status >= 2 ? '#16a34a' : '#2563eb',
                  borderRadius: 5,
                }}
