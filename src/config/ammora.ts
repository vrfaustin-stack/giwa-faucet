import { defineChain, type Address } from 'viem';

export const giwaSepolia = defineChain({
  id: 91342,
  name: 'GIWA Sepolia',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: {
    default: { http: [import.meta.env.VITE_GIWA_RPC_URL || 'https://giwa.io'] },
  },
  blockExplorers: {
    default: { name: 'GIWA Explorer', url: 'https://giwa.io' },
  },
  testnet: true,
});

export const PINNED_GIWA_V4_DEPLOYMENT = {
  chainId: 91342,
  protocolVersion: 4,
  contracts: {
    factory: '0x35353a2Dab7426EcCAe6f5FB267702a542ab68fA' as Address,
    feePolicy: '0x17B44C14F640fD429740FA3220f47a567c62725C' as Address,
    firstBuyExecutor: '0x1a19a3b0e69b33db3a2f9b2487866b4be04dd451' as Address,
    configRegistry: '0x6d043014972b87406C4757a5f2d655A24e0b0aF9' as Address,
    mathModule: '0xbF5f52525E7415896bCa7f7cBADcEB294dF173ef' as Address,
    graduationAdapter: '0xF1A0f23036Aae88EEcecd1D9205Dd78c388fe263' as Address,
    weth: '0x4200000000000000000000000000000000000006' as Address,
  },
} as const;

export interface FeePreset {
  id: string;
  label: string;
  ownerFeeBps: number;
  ownerFeePercent: number;
  protocolFeeBps: number;
  creatorShareOfNonProtocolBps: number;
}

export const APPROVED_FEE_PRESETS: FeePreset[] = [
  {
    id: 'preset-100',
    label: '1.0% Owner Fee (Standard)',
    ownerFeeBps: 100,
    ownerFeePercent: 1.0,
    protocolFeeBps: 25,
    creatorShareOfNonProtocolBps: 5000,
  },
  {
    id: 'preset-150',
    label: '1.5% Owner Fee (GIWA PUMP Preferred)',
    ownerFeeBps: 150,
    ownerFeePercent: 1.5,
    protocolFeeBps: 25,
    creatorShareOfNonProtocolBps: 6000,
  },
  {
    id: 'preset-200',
    label: '2.0% Owner Fee (High Yield)',
    ownerFeeBps: 200,
    ownerFeePercent: 2.0,
    protocolFeeBps: 25,
    creatorShareOfNonProtocolBps: 7000,
  },
];

export const PROJECT_PREFERENCES = {
  name: 'GIWA FAUCET',
  preferredOwnerFeePercent: 1.5,
};
