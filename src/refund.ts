import {
  buildOnchainRefundTransaction,
  type OnchainRefundResult,
  parseSwapRefundFile,
  type SwapRefundFile,
  type SwapRefundTerms,
  swapRefundTerms,
} from "@satora/swap";
import type { Utxo } from "./esplora.js";

export interface LoadedFile {
  file: SwapRefundFile;
  terms: SwapRefundTerms;
}

/**
 * Parses and checks a refund file. Throws with a readable reason if the file
 * is not a Satora refund file or its keys do not unlock its HTLC address.
 */
export function loadRefundFile(text: string): LoadedFile {
  const file = parseSwapRefundFile(text);
  return { file, terms: swapRefundTerms(file) };
}

export const DIRECTION_LABELS: Record<string, string> = {
  bitcoin_to_lightning: "Bitcoin → Lightning",
  bitcoin_to_evm: "Bitcoin → EVM",
  btc_to_arkade: "Bitcoin → Arkade",
};

/**
 * Whether the refund path is open at chain time `mtp`. A timestamp lock is
 * final once the tip's median time past is strictly past it (BIP 113).
 */
export function lockState(
  refundLocktime: number,
  mtp: number,
): { open: true } | { open: false; remainingSeconds: number } {
  if (mtp > refundLocktime) return { open: true };
  return { open: false, remainingSeconds: refundLocktime - mtp + 1 };
}

/** Builds and signs the refund of one deposit to `destination`. */
export function buildRefund(
  terms: SwapRefundTerms,
  utxo: Utxo,
  destination: string,
  feeRateSatPerVb: number,
): OnchainRefundResult {
  return buildOnchainRefundTransaction({
    fundingTxId: utxo.txid,
    fundingVout: utxo.vout,
    htlcAmount: BigInt(utxo.value),
    hashLock: terms.hashLock,
    serverPubKey: terms.serverPubKey,
    userPubKey: terms.userPubKey,
    userSecretKey: terms.userSecretKey,
    refundLocktime: terms.refundLocktime,
    destinationAddress: destination.trim(),
    feeRateSatPerVb,
    network: terms.network,
    btcHtlcScriptVersion: terms.btcHtlcScriptVersion,
  });
}

/** "2 h 05 min", "3 days 4 h", "45 s". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const days = Math.floor(s / 86_400);
  const hours = Math.floor((s % 86_400) / 3_600);
  const minutes = Math.floor((s % 3_600) / 60);
  if (days > 0) return `${days} day${days === 1 ? "" : "s"} ${hours} h`;
  if (hours > 0) return `${hours} h ${String(minutes).padStart(2, "0")} min`;
  if (minutes > 0) return `${minutes} min`;
  return `${s} s`;
}

export function formatSats(sats: number | bigint): string {
  const n = Number(sats);
  return `${n.toLocaleString("en-US")} sats (${(n / 1e8).toFixed(8)} BTC)`;
}
