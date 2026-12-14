import Decimal from "break_infinity.js";

export { Decimal };
export type DecimalSource = Decimal | number | string;

export const D = (v: DecimalSource): Decimal => new Decimal(v);
export const ZERO = (): Decimal => new Decimal(0);

export function isFiniteDec(d: Decimal): boolean {
  return Number.isFinite(d.mantissa) && Number.isFinite(d.exponent);
}

/** Lenient parse for save data. Returns null for anything that isn't a real number. */
export function parseDec(v: unknown): Decimal | null {
  if (typeof v === "number") return Number.isFinite(v) ? new Decimal(v) : null;
  if (typeof v !== "string") return null;
  const s = v.trim().replace(/_/g, "").replace(/,/g, "");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null;
  const d = Decimal.fromString(s);
  return isFiniteDec(d) ? d : null;
}

/** Readable string for the save file: "1234.5" for normal sizes, "1.5e300" for huge ones. */
export function decToString(d: Decimal): string {
  if (!isFiniteDec(d) || d.eq(0)) return "0";
  if (d.abs().lt(1e21)) {
    const n = d.toNumber();
    return String(Math.round(n * 1e4) / 1e4);
  }
  const m = Math.round(d.mantissa * 1e6) / 1e6;
  return `${m}e${d.exponent}`;
}

export type Notation = "letters" | "scientific";

const SHORT = ["", "K", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No", "Dc"];
const ABC = "abcdefghijklmnopqrstuvwxyz";

function sci(d: Decimal): string {
  let m = d.mantissa;
  let e = d.exponent;
  let ms = m.toFixed(2);
  if (Math.abs(parseFloat(ms)) >= 10) {
    e += 1;
    ms = (m / 10).toFixed(2);
  }
  return `${ms}e${e}`;
}

/** Short display form: 950, 1.23K, 45.6M, ... then aa, ab, ... or 1.23e45. */
export function fmt(value: DecimalSource, notation: Notation = "letters"): string {
  const d = value instanceof Decimal ? value : new Decimal(value);
  if (!isFiniteDec(d)) return "?";
  if (d.lt(0)) return "-" + fmt(d.neg(), notation);
  if (d.lt(10)) {
    const n = d.toNumber();
    return Number.isInteger(n) ? String(n) : (Math.floor(n * 10) / 10).toFixed(1);
  }
  if (d.lt(1000)) return String(Math.floor(d.toNumber()));
  if (notation === "scientific") {
    if (d.lt(1e6)) return Math.floor(d.toNumber()).toLocaleString("en-US");
    return sci(d);
  }
  let tier = Math.floor(d.exponent / 3);
  let scaled = d.mantissa * Math.pow(10, d.exponent - tier * 3);
  if (scaled >= 999.995) {
    tier += 1;
    scaled /= 1000;
  }
  let suffix: string;
  if (tier < SHORT.length) suffix = SHORT[tier];
  else {
    const idx = tier - SHORT.length;
    const first = Math.floor(idx / 26);
    if (first >= 26) return sci(d);
    suffix = ABC[first] + ABC[idx % 26];
  }
  const digits = scaled < 10 ? 2 : scaled < 100 ? 1 : 0;
  return scaled.toFixed(digits) + suffix;
}

/** Whole-number display for counts (floors fractions). */
export function fmtInt(value: DecimalSource, notation: Notation = "letters"): string {
  const d = value instanceof Decimal ? value : new Decimal(value);
  return fmt(d.lt(1e15) ? d.floor() : d, notation);
}

export function fmtTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h >= 48) return `${Math.floor(h / 24)}d ${h % 24}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${sec}s`;
  return `${sec}s`;
}
