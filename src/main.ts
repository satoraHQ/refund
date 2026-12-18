import type { OnchainRefundResult } from "@satora/swap";
import { DEFAULT_ESPLORA, EXPLORER_TX, Esplora, type Utxo } from "./esplora.js";
import {
  buildRefund,
  DIRECTION_LABELS,
  formatDuration,
  formatSats,
  type LoadedFile,
  loadRefundFile,
  lockState,
} from "./refund.js";

const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;

/** Builds an element; text only, never HTML, since the file is untrusted. */
function el(
  tag: string,
  attrs: Record<string, string> = {},
  ...children: (Node | string)[]
): HTMLElement {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
}

function showError(id: string, error: unknown) {
  const node = $(id);
  if (error === undefined) {
    node.hidden = true;
    node.textContent = "";
    return;
  }
  node.hidden = false;
  node.textContent = error instanceof Error ? error.message : String(error);
}

let loaded: LoadedFile | undefined;
let deposits: Utxo[] = [];
let lockOpen = false;

// ---------------------------------------------------------------- step 1

async function onFile(file: File) {
  showError("file-error", undefined);
  reset();
  try {
    loaded = loadRefundFile(await file.text());
  } catch (error) {
    loaded = undefined;
    showError("file-error", error);
    return;
  }
  const { file: f, terms } = loaded;
  $("drop-text").textContent = file.name;
  const info = $("swap-info");
  info.replaceChildren(
    ...fact("Swap", f.swapId),
    ...fact("Direction", DIRECTION_LABELS[f.direction] ?? f.direction),
    ...fact("Network", terms.network),
    ...fact("HTLC address", terms.htlcAddress),
    ...fact(
      "Refund possible after",
      new Date(terms.refundLocktime * 1000).toLocaleString(),
    ),
    ...fact("File created", new Date(f.exportedAt).toLocaleString()),
  );
  info.hidden = false;
  $<HTMLInputElement>("esplora").value = DEFAULT_ESPLORA[terms.network];
  $("step-chain").hidden = false;
  $<HTMLInputElement>("destination").placeholder =
    terms.network === "mainnet" ? "bc1q…" : "tb1q… / bcrt1q…";
  void check();
}

function fact(term: string, value: string): HTMLElement[] {
  return [el("dt", {}, term), el("dd", {}, value)];
}

function reset() {
  deposits = [];
  lockOpen = false;
  $("swap-info").hidden = true;
  $("step-chain").hidden = true;
  $("step-refund").hidden = true;
  $("chain-status").replaceChildren();
  $("review-out").replaceChildren();
  showError("chain-error", undefined);
  showError("refund-error", undefined);
}

// ---------------------------------------------------------------- step 2

function esplora(): Esplora {
  return new Esplora($<HTMLInputElement>("esplora").value.trim());
}

async function check() {
  if (!loaded) return;
  const { terms } = loaded;
  const status = $("chain-status");
  showError("chain-error", undefined);
  status.replaceChildren(el("p", { class: "muted" }, "Checking the chain…"));
  $("step-refund").hidden = true;
  $("review-out").replaceChildren();
  try {
    const api = esplora();
    const [chain, utxos, feeRate] = await Promise.all([
      api.chainTime(),
      api.utxos(terms.htlcAddress),
      api.feeRate(),
    ]);
    deposits = utxos;
    const lock = lockState(terms.refundLocktime, chain.mtp);
    lockOpen = lock.open;

    const parts: HTMLElement[] = [];
    if (utxos.length === 0) {
      const funded = await api.everFunded(terms.htlcAddress);
      parts.push(
        el(
          "p",
          { class: "status warn" },
          funded
            ? "Nothing left at the HTLC address: the deposit was already spent, either by the swap completing or by an earlier refund."
            : "No deposit found at the HTLC address. If you just paid, wait for the transaction to show up and check again.",
        ),
      );
    } else {
      const total = utxos.reduce((sum, u) => sum + u.value, 0);
      parts.push(
        el(
          "p",
          { class: "status" },
          `Locked: ${formatSats(total)} in ${utxos.length} deposit${utxos.length === 1 ? "" : "s"}.`,
        ),
      );
      const list = el("ul", { class: "deposits" });
      for (const u of utxos)
        list.append(
          el(
            "li",
            {},
            el("code", {}, `${u.txid}:${u.vout}`),
            ` ${formatSats(u.value)}${u.confirmed ? "" : " (unconfirmed)"}`,
          ),
        );
      parts.push(list);
    }

    parts.push(
      lock.open
        ? el(
            "p",
            { class: "status ok" },
            "The timelock has passed: the refund can be broadcast now.",
          )
        : el(
            "p",
            { class: "status warn" },
            `Timelock still running: about ${formatDuration(lock.remainingSeconds)} to go. ` +
              "Bitcoin checks it against the median time of the last 11 blocks, which runs about an hour behind the clock. " +
              "You can prepare the refund now and broadcast it later.",
          ),
    );
    parts.push(
      el(
        "p",
        { class: "muted small" },
        `Chain tip ${chain.height}, median time ${new Date(chain.mtp * 1000).toLocaleString()}.`,
      ),
    );
    status.replaceChildren(...parts);

    if (utxos.length > 0) {
      $<HTMLInputElement>("fee-rate").value = String(feeRate);
      $("step-refund").hidden = false;
    }
  } catch (error) {
    status.replaceChildren();
    showError("chain-error", error);
  }
}

// ---------------------------------------------------------------- step 3

function review() {
  if (!loaded) return;
  showError("refund-error", undefined);
  const out = $("review-out");
  out.replaceChildren();
  const destination = $<HTMLInputElement>("destination").value.trim();
  const feeRate = Number($<HTMLInputElement>("fee-rate").value);
  if (!destination) return showError("refund-error", "Enter your address.");
  if (!Number.isFinite(feeRate) || feeRate < 1)
    return showError("refund-error", "The fee rate must be at least 1 sat/vB.");

  let refunds: OnchainRefundResult[];
  try {
    refunds = deposits.map((u) =>
      buildRefund(loaded!.terms, u, destination, feeRate),
    );
  } catch (error) {
    return showError("refund-error", error);
  }

  for (const [i, refund] of refunds.entries()) {
    const card = el("div", { class: "refund" });
    const facts = el(
      "dl",
      { class: "facts" },
      ...fact("You receive", formatSats(refund.refundAmount)),
      ...fact("Network fee", formatSats(refund.fee)),
      ...fact("To", destination),
      ...fact("Transaction", refund.txId),
    );
    const result = el("div");
    const broadcast = el(
      "button",
      { type: "button", class: "primary" },
      lockOpen ? "Broadcast refund" : "Broadcast (timelock still running)",
    ) as HTMLButtonElement;
    broadcast.disabled = !lockOpen;
    broadcast.addEventListener("click", async () => {
      broadcast.disabled = true;
      broadcast.textContent = "Broadcasting…";
      try {
        const txid = await esplora().broadcast(refund.txHex);
        broadcast.textContent = "Broadcast";
        const explorer = EXPLORER_TX[loaded!.terms.network];
        result.replaceChildren(
          el(
            "p",
            { class: "status ok" },
            "Refund broadcast. ",
            explorer
              ? el(
                  "a",
                  { href: `${explorer}${txid}`, target: "_blank", rel: "noopener" },
                  "View transaction",
                )
              : txid,
          ),
        );
      } catch (error) {
        broadcast.disabled = false;
        broadcast.textContent = "Broadcast refund";
        result.replaceChildren(
          el(
            "p",
            { class: "error" },
            error instanceof Error ? error.message : String(error),
          ),
        );
      }
    });
    const copy = el("button", { type: "button" }, "Copy raw transaction");
    copy.addEventListener("click", async () => {
      await navigator.clipboard.writeText(refund.txHex);
      copy.textContent = "Copied";
      setTimeout(() => (copy.textContent = "Copy raw transaction"), 1500);
    });
    if (refunds.length > 1)
      card.append(el("h3", {}, `Deposit ${i + 1} of ${refunds.length}`));
    card.append(facts, el("div", { class: "actions" }, broadcast, copy), result);
    out.append(card);
  }
}

// ---------------------------------------------------------------- wiring

const input = $<HTMLInputElement>("file-input");
input.addEventListener("change", () => {
  const file = input.files?.[0];
  if (file) void onFile(file);
});
const drop = $("drop");
drop.addEventListener("dragover", (e) => {
  e.preventDefault();
  drop.classList.add("over");
});
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  const file = e.dataTransfer?.files[0];
  if (file) void onFile(file);
});
$("check").addEventListener("click", () => void check());
$("review").addEventListener("click", review);
