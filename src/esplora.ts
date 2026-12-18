import type { BitcoinNetwork } from "@satora/swap";

/** Default Esplora API per network. `signet` is Mutinynet, as on Satora. */
export const DEFAULT_ESPLORA: Record<BitcoinNetwork, string> = {
  mainnet: "https://mempool.space/api",
  testnet: "https://mempool.space/testnet/api",
  signet: "https://mutinynet.com/api",
  regtest: "http://localhost:3000",
};

/** Block explorer transaction page per network, if there is a public one. */
export const EXPLORER_TX: Partial<Record<BitcoinNetwork, string>> = {
  mainnet: "https://mempool.space/tx/",
  testnet: "https://mempool.space/testnet/tx/",
  signet: "https://mutinynet.com/tx/",
};

export interface Utxo {
  txid: string;
  vout: number;
  value: number;
  confirmed: boolean;
}

/** The few Esplora endpoints a refund needs. No other server is contacted. */
export class Esplora {
  readonly base: string;

  constructor(base: string) {
    this.base = base.replace(/\/+$/, "");
  }

  async #get(path: string): Promise<Response> {
    const response = await fetch(`${this.base}${path}`);
    if (!response.ok)
      throw new Error(
        `Esplora ${path} answered ${response.status}: ${await response.text()}`,
      );
    return response;
  }

  /** The chain tip's median time past, which CLTV timelocks are checked against. */
  async chainTime(): Promise<{ mtp: number; height: number }> {
    const hash = (await (await this.#get("/blocks/tip/hash")).text()).trim();
    const block = (await (await this.#get(`/block/${hash}`)).json()) as {
      mediantime: number;
      height: number;
    };
    return { mtp: block.mediantime, height: block.height };
  }

  /** Unspent outputs at `address`, mempool included. */
  async utxos(address: string): Promise<Utxo[]> {
    const list = (await (
      await this.#get(`/address/${address}/utxo`)
    ).json()) as {
      txid: string;
      vout: number;
      value: number;
      status: { confirmed: boolean };
    }[];
    return list.map((u) => ({
      txid: u.txid,
      vout: u.vout,
      value: u.value,
      confirmed: u.status.confirmed,
    }));
  }

  /** Whether `address` ever received anything (to tell "spent" from "never paid"). */
  async everFunded(address: string): Promise<boolean> {
    const stats = (await (await this.#get(`/address/${address}`)).json()) as {
      chain_stats: { funded_txo_count: number };
      mempool_stats: { funded_txo_count: number };
    };
    return (
      stats.chain_stats.funded_txo_count + stats.mempool_stats.funded_txo_count >
      0
    );
  }

  /** Suggested fee rate (sat/vB) to confirm within about two blocks. */
  async feeRate(): Promise<number> {
    try {
      const estimates = (await (
        await this.#get("/fee-estimates")
      ).json()) as Record<string, number>;
      const rate = estimates["2"] ?? estimates["3"] ?? estimates["6"];
      return rate ? Math.max(1, Math.ceil(rate)) : 2;
    } catch {
      return 2;
    }
  }

  /** Broadcasts a raw transaction and returns its txid. */
  async broadcast(txHex: string): Promise<string> {
    const response = await fetch(`${this.base}/tx`, {
      method: "POST",
      body: txHex,
    });
    const text = (await response.text()).trim();
    if (!response.ok) throw new Error(`Broadcast rejected: ${text}`);
    return text;
  }
}
