// The SDK bundles a copy of @noble/hashes that reads `webcrypto` from node's
// `crypto` module. Vite stubs node modules out in the browser, so point it at
// the browser's own Web Crypto instead.
export const webcrypto = globalThis.crypto;
export default { webcrypto };
