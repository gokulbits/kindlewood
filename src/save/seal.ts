// Sealed saves: the save text is scrambled and signed, so editing it in storage (by hand, or with
// a script) is caught on load. The key ships with the game, so this stops casual and scripted
// edits, not someone willing to dig the key out of the bundle. Only a server can do better.

const PREFIX = "KW1";

export class TamperError extends Error {
  constructor(message = "the save was changed outside the game") {
    super(message);
    this.name = "TamperError";
  }
}

// ---------- SHA-256 / HMAC (sync, so loading stays synchronous) ----------

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256(data: Uint8Array): Uint8Array {
  const bitLen = data.length * 8;
  const padded = new Uint8Array(((data.length + 9 + 63) >> 6) << 6);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bitLen / 2 ** 32));
  view.setUint32(padded.length - 4, bitLen >>> 0);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const W = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const a = W[i - 15];
      const b = W[i - 2];
      const s0 = rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3);
      const s1 = rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  H.forEach((v, i) => ov.setUint32(i * 4, v));
  return out;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export function hmac(key: Uint8Array, msg: Uint8Array): Uint8Array {
  const k = new Uint8Array(64);
  k.set(key.length > 64 ? sha256(key) : key);
  const ipad = k.map((b) => b ^ 0x36);
  const opad = k.map((b) => b ^ 0x5c);
  return sha256(concat(opad, sha256(concat(ipad, msg))));
}

// ---------- the key ----------

const enc = new TextEncoder();
const dec = new TextDecoder();

// pieced together at runtime so it isn't one greppable string in the bundle
let key: Uint8Array | null = null;
function getKey(): Uint8Array {
  if (key) return key;
  const parts = [[107, 105, 110, 100, 108, 101], [119, 111, 111, 100], [35, 101, 109, 98, 101, 114, 115], [33, 55, 51, 49]];
  const salt = enc.encode(parts.map((p) => String.fromCharCode(...p)).join(":"));
  key = sha256(concat(salt, enc.encode("hearth-and-grove"), salt.slice().reverse()));
  return key;
}

// ---------- helpers ----------

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

function toB64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function fromB64(text: string): Uint8Array {
  const bin = atob(text);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** XOR with a SHA-256 keystream; the same call scrambles and unscrambles. */
function scramble(data: Uint8Array, nonce: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length);
  const k = getKey();
  const counter = new Uint8Array(4);
  const cv = new DataView(counter.buffer);
  for (let block = 0; block * 32 < data.length; block++) {
    cv.setUint32(0, block);
    const ks = sha256(concat(k, nonce, counter));
    const base = block * 32;
    for (let i = 0; i < 32 && base + i < data.length; i++) out[base + i] = data[base + i] ^ ks[i];
  }
  return out;
}

/** Constant-time-ish compare; mostly so the check reads as deliberate. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// ---------- public ----------

export function isSealed(text: string): boolean {
  return text.trim().startsWith(PREFIX + ".");
}

export function seal(json: string): string {
  const nonce = new Uint8Array(8);
  crypto.getRandomValues(nonce);
  const body = toB64(scramble(enc.encode(json), nonce));
  const head = `${PREFIX}.${hex(nonce)}.${body}`;
  return `${head}.${hex(hmac(getKey(), enc.encode(head)))}`;
}

/** Sealed text -> the save JSON inside. Throws TamperError if it was altered in any way. */
export function unseal(text: string): string {
  const parts = text.trim().split(".");
  if (parts.length !== 4 || parts[0] !== PREFIX) throw new TamperError("not a Kindlewood save");
  const [, nonceHex, body, sig] = parts;
  const head = `${PREFIX}.${nonceHex}.${body}`;
  if (!same(sig, hex(hmac(getKey(), enc.encode(head))))) throw new TamperError();
  if (!/^[0-9a-f]{16}$/.test(nonceHex)) throw new TamperError();
  const nonce = Uint8Array.from(nonceHex.match(/../g)!, (h) => parseInt(h, 16));
  try {
    return dec.decode(scramble(fromB64(body), nonce));
  } catch {
    throw new TamperError();
  }
}
