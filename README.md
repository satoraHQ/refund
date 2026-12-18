# Satora swap refund

A standalone page that refunds a [Satora](https://satora.io) on-chain Bitcoin
swap from its **refund file**, the `satora-refund-<swap id>.json` a payment page
offers for download before you pay.

It covers swaps funded through an on-chain Bitcoin HTLC (`bitcoin_to_lightning`,
`bitcoin_to_evm`, `btc_to_arkade`). If such a swap fails (paid late, underpaid,
expired invoice), the bitcoin stays locked until the swap's timelock, after
which only your refund key can move it. This page uses the key in the file to
send it back to an address you choose.

## How it works

Everything runs in your browser. The page never contacts Satora:

1. **Load the file.** `parseSwapRefundFile` from
   [`@satora/swap`](https://www.npmjs.com/package/@satora/swap) checks that the
   key in the file really unlocks the file's HTLC address.
2. **Check the chain** on an Esplora API (mempool.space by default; any
   Esplora works, including your own). The page reads the tip's median time
   past (what Bitcoin checks timelocks against), the deposits at the HTLC
   address, and a fee estimate.
3. **Refund.** `buildOnchainRefundTransaction` signs one refund per deposit,
   locally. You review the amount and fee, then broadcast through the same
   Esplora, or copy the raw transaction and broadcast it any way you like.

The refund file is a private key for that one swap: anyone holding it controls
the swap. Keep it like a wallet backup and don't share it, including with
support.

The built page sets a Content Security Policy that only allows its own scripts
and lets it connect only to HTTPS hosts (and localhost, for regtest).

## Run it yourself

```sh
pnpm install
pnpm dev        # http://localhost:5173
pnpm test
pnpm build      # static files in dist/, servable from any path
```

`dist/` also works opened straight from disk, if you'd rather not trust any
host. `main` deploys to GitHub Pages through `.github/workflows/pages.yml`, from
the locked dependencies in `pnpm-lock.yaml`.

## Networks

The network comes from the file. Default Esplora per network: mainnet
`https://mempool.space/api`, testnet `https://mempool.space/testnet/api`,
signet (Mutinynet) `https://mutinynet.com/api`, regtest `http://localhost:3000`.

## License

MIT
