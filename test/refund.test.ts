import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Esplora } from "../src/esplora.js";
import {
  buildRefund,
  formatDuration,
  loadRefundFile,
  lockState,
} from "../src/refund.js";

// A btc_to_arkade swap on regtest, from the SDK's public test mnemonic.
const FILE = readFileSync(new URL("./regtest-refund.json", import.meta.url), "utf8");
const DESTINATION = "bcrt1qw508d6qejxtdg4y5r3zarvary0c5xw7kygt080";

afterEach(() => vi.unstubAllGlobals());

describe("refund file", () => {
  it("loads the terms of a valid file", () => {
    const { file, terms } = loadRefundFile(FILE);
    expect(file.direction).toBe("btc_to_arkade");
    expect(terms.network).toBe("regtest");
    expect(terms.htlcAddress).toBe(file.htlcAddress);
    expect(terms.serverPubKey).toHaveLength(64);
  });

  it("rejects other files and tampered keys", () => {
    expect(() => loadRefundFile("{}")).toThrow(/format/);
    const tampered = JSON.parse(FILE);
    tampered.refundLocktime += 1;
    expect(() => loadRefundFile(JSON.stringify(tampered))).toThrow(
      /Invalid refund file/,
    );
  });

  it("signs a refund of a deposit to the destination", () => {
    const { terms } = loadRefundFile(FILE);
    const refund = buildRefund(
      terms,
      { txid: "ab".repeat(32), vout: 0, value: 50_000, confirmed: true },
      DESTINATION,
      4,
    );
    expect(refund.refundAmount + refund.fee).toBe(50_000n);
    expect(refund.htlcAddress).toBe(terms.htlcAddress);
    expect(refund.txHex).toMatch(/^02000000/);
  });
});

describe("lockState", () => {
  it("opens only once the median time past is strictly past the lock", () => {
    expect(lockState(100, 99)).toEqual({ open: false, remainingSeconds: 2 });
    expect(lockState(100, 100)).toEqual({ open: false, remainingSeconds: 1 });
    expect(lockState(100, 101)).toEqual({ open: true });
  });
});

describe("formatDuration", () => {
  it.each([
    [45, "45 s"],
    [125, "2 min"],
    [3_900, "1 h 05 min"],
    [90_000, "1 day 1 h"],
  ])("%i s → %s", (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });
});

describe("Esplora", () => {
  it("reads the tip's median time past", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/blocks/tip/hash")
          ? new Response("00ff\n")
          : Response.json({ mediantime: 123, height: 7 }),
      ),
    );
    expect(await new Esplora("http://e.test/").chainTime()).toEqual({
      mtp: 123,
      height: 7,
    });
  });

  it("falls back to 2 sat/vB when fee estimates fail", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    expect(await new Esplora("http://e.test").feeRate()).toBe(2);
  });
});
