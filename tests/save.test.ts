import { describe, expect, it } from "vitest";
import { newGame } from "../src/engine/state";
import { D } from "../src/engine/num";
import { xpForLevel } from "../src/engine/xp";
import { sanitizeSave, toSaveText } from "../src/save/schema";
import { SaveStore, SAVE_KEY, BACKUP_KEY, BROKEN_KEY, SEALED_FLAG, LEGACY_UNTIL, decodeImport, sealState } from "../src/save/storage";
import { TamperError, hmac, seal, sha256, unseal } from "../src/save/seal";
import { enforcePlausible } from "../src/save/integrity";
import { applyOffline } from "../src/engine/offline";

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const enc = new TextEncoder();
/** The JSON inside a stored, sealed save. */
const inside = (mem: Storage, key: string) => JSON.parse(unseal(mem.getItem(key)!));

class MemStorage implements Storage {
  m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
}

describe("sanitize", () => {
  it("fixes bad values instead of throwing", () => {
    const { state, issues } = sanitizeSave(
      {
        saveVersion: 1,
        gold: "banana",
        skills: { forestry: { level: 150, xp: -5 }, joinery: "nope", sailing: { xp: 1 } },
        inventory: { pine_log: "NaN", oak_log: "-3", unicorn: "5", birch_log: "1.5e3" },
        upgrades: { honed_axe: 2.7, woodcutter: "x" },
        settings: { notation: "roman" },
        lastTickAt: "not a date",
        glod: 5,
      },
      1000,
    );
    expect(state.gold.toNumber()).toBe(0);
    expect(state.skills.forestry.level).toBe(99);
    expect(state.skills.forestry.xp).toBe(xpForLevel(99));
    expect(state.skills.joinery.level).toBe(1);
    expect(state.inventory.pine_log).toBeUndefined();
    expect(state.inventory.oak_log).toBeUndefined();
    expect(state.inventory.birch_log.toNumber()).toBe(1500);
    expect(state.upgrades.honed_axe).toBe(2);
    expect(state.upgrades.woodcutter).toBeUndefined();
    expect(state.settings.notation).toBe("letters");
    expect(state.lastTickAt).toBe(1000);
    expect(issues.length).toBeGreaterThan(8);
  });

  it("round trips a game", () => {
    const g = newGame(5000);
    g.gold = D("1.5e300");
    g.skills.forestry = { level: 10, xp: xpForLevel(10) + 3 };
    const text = toSaveText(g, 6000);
    expect(text).toContain('"gold": "1.5e300"');
    const { state, issues } = sanitizeSave(JSON.parse(text), 7000);
    expect(issues).toEqual([]);
    expect(state.gold.exponent).toBe(300);
    expect(state.skills.forestry.level).toBe(10);
  });

  it("level edit wins when xp is untouched", () => {
    const prev = newGame(0);
    const { state } = sanitizeSave({ skills: { forestry: { level: 40, xp: 0 } } }, 0, prev);
    expect(state.skills.forestry).toEqual({ level: 40, xp: xpForLevel(40) });
    const r2 = sanitizeSave({ skills: { forestry: { level: 1, xp: xpForLevel(30) } } }, 0, prev);
    expect(r2.state.skills.forestry.level).toBe(30);
  });
});

describe("seal", () => {
  it("sha256 and hmac match the standard test vectors", () => {
    expect(hex(sha256(enc.encode("abc")))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(hex(sha256(new Uint8Array(0)))).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    // RFC 4231 case 2
    expect(hex(hmac(enc.encode("Jefe"), enc.encode("what do ya want for nothing?")))).toBe("5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
  });

  it("round-trips, hides the contents, and rejects any change", () => {
    const json = toSaveText(newGame(0), 0);
    const sealed = seal(json);
    expect(unseal(sealed)).toBe(json);
    expect(sealed).not.toContain("gold");
    // flip one character anywhere in the body or the signature
    for (const at of [10, Math.floor(sealed.length / 2), sealed.length - 3]) {
      const c = sealed[at] === "A" ? "B" : "A";
      const bad = sealed.slice(0, at) + c + sealed.slice(at + 1);
      expect(() => unseal(bad)).toThrow(TamperError);
    }
    expect(() => unseal(json)).toThrow(TamperError);
  });
});

describe("SaveStore", () => {
  it("writes sealed saves, keeps a backup, and ignores outside edits", () => {
    const mem = new MemStorage();
    const store = new SaveStore(mem);
    const first = store.loadInitial(0);
    expect(first.source).toBe("new");
    first.state.stats.lifetimeGold = D(100);
    first.state.gold = D(10);
    store.write(first.state, 1);
    first.state.gold = D(20);
    store.write(first.state, 2);
    expect(mem.getItem(SEALED_FLAG)).toBe("1");
    expect(inside(mem, BACKUP_KEY).gold).toBe("10");
    expect(store.isExternallyChanged()).toBe(false);

    // edit in devtools: swap in plain JSON with more gold
    const edited = inside(mem, SAVE_KEY);
    edited.gold = "999999";
    mem.setItem(SAVE_KEY, JSON.stringify(edited));
    expect(store.isExternallyChanged()).toBe(true);
    const ext = store.loadExternal(3, first.state);
    expect(ext.source).toBe("kept");
    expect(ext.state.gold.toNumber()).toBe(20);
    expect(ext.notices[0]).toMatch(/changed outside the game/);
    // and the running game was written back over the edit
    expect(inside(mem, SAVE_KEY).gold).toBe("20");

    // another tab's genuine save is picked up
    const other = newGame(0);
    other.stats.lifetimeGold = D(500);
    other.gold = D(77);
    mem.setItem(SAVE_KEY, sealState(other, 4));
    expect(store.loadExternal(4, first.state).state.gold.toNumber()).toBe(77);

    // a cold load of a tampered save falls back to the backup
    const good = mem.getItem(SAVE_KEY)!;
    mem.setItem(SAVE_KEY, good.slice(0, -1) + (good.endsWith("0") ? "1" : "0"));
    const cold = new SaveStore(mem).loadInitial(5);
    expect(cold.source).toBe("backup");
    expect(cold.notices[0]).toMatch(/changed outside the game/);
  });

  it("only imports saves the game sealed", () => {
    const sealed = sealState(newGame(0), 0);
    expect(decodeImport("  " + sealed + "\n")).toBe(sealed);
    expect(() => decodeImport('{"gold":"5"}')).toThrow(/isn't a save exported/);
  });

  it("trusts plain JSON only from before sealing, and only until the cutoff", () => {
    const plain = toSaveText(newGame(0), 0);
    const mem = new MemStorage();
    mem.setItem(SAVE_KEY, plain);
    expect(new SaveStore(mem).loadInitial(LEGACY_UNTIL - 1000).source).toBe("save");
    expect(new SaveStore(mem).loadInitial(LEGACY_UNTIL + 1000).source).toBe("new");
    mem.setItem(SEALED_FLAG, "1");
    mem.setItem(SAVE_KEY, plain);
    expect(new SaveStore(mem).loadInitial(LEGACY_UNTIL - 1000).source).toBe("new");
  });
});

describe("plausibility", () => {
  it("cuts gold that was never earned", () => {
    const s = newGame(0);
    s.stats.lifetimeGold = D(1000);
    s.gold = D(1e9);
    const issues = enforcePlausible(s);
    expect(issues[0].path).toBe("gold");
    expect(s.gold.toNumber()).toBe(1000);
    s.gold = D(400);
    expect(enforcePlausible(s)).toEqual([]);
  });
});

describe("clock changes", () => {
  it("time handed out with the clock ahead is taken off the next absence", () => {
    const s = newGame(0);
    s.stats.clockDebt = 3 * 3600;
    const sum = applyOffline(s, 5 * 3600 * 1000);
    expect(sum.owedSeconds).toBe(3 * 3600);
    expect(sum.simulatedSeconds).toBe(2 * 3600);
    expect(s.stats.clockDebt).toBe(0);
  });

  it("opening the game with the clock set back, then putting it right, gives nothing", () => {
    const HOUR = 3_600_000;
    const s = newGame(0);
    s.lastTickAt = 20 * HOUR;
    // opened six hours early: the save looks like it's from the future
    const early = sanitizeSave(JSON.parse(toSaveText(s, 20 * HOUR)), 14 * HOUR).state;
    expect(early.lastTickAt).toBe(14 * HOUR);
    expect(early.stats.clockDebt).toBe(6 * 3600);
    expect(applyOffline(early, 20 * HOUR).simulatedSeconds).toBe(0);
    // a save from a clock years out owes one full absence, not years of them
    s.lastTickAt = 1e6 * HOUR;
    expect(sanitizeSave(JSON.parse(toSaveText(s, 20 * HOUR)), 20 * HOUR).state.stats.clockDebt).toBe(8 * 3600);
  });
});

describe("old saves", () => {
  it("a phase 1 (v1) save loads cleanly in v2", async () => {
    const text = (await import("./fixtures/save-v1.json?raw")).default;
    const mem = new MemStorage();
    mem.setItem(SAVE_KEY, text);
    const out = new SaveStore(mem).loadInitial(Date.parse("2026-12-14T09:30:00.000Z"));
    expect(out.source).toBe("save");
    expect(out.issues).toEqual([]);
    expect(out.notices[0]).toMatch(/upgraded from v1/);
    expect(out.state.gold.toNumber()).toBe(1520.5);
    expect(out.state.skills.forestry.level).toBe(12);
    expect(out.state.upgrades.woodcutter).toBe(2);
    expect(out.state.buildings).toEqual({});
    expect(out.state.skills.mining.level).toBe(1);
    expect(out.state.combat.zone).toBeNull();
  });
});

describe("editing a running game", () => {
  it("keeps current gold when the edited value is garbage", () => {
    const prev = newGame(0);
    prev.gold = D(1234);
    const raw = JSON.parse(toSaveText(prev, 0));
    raw.gold = "lots";
    const { state, issues } = sanitizeSave(raw, 0, prev);
    expect(state.gold.toNumber()).toBe(1234);
    expect(issues[0].message).toContain("reset to 1234");
  });

  it("applies a level edit even if helpers earned xp meanwhile", () => {
    const prev = newGame(0);
    const raw = JSON.parse(toSaveText(prev, 0));
    raw.skills.forestry.level = 40;
    prev.skills.forestry.xp += 3; // game ticked after the text was taken
    const { state } = sanitizeSave(raw, 0, prev);
    expect(state.skills.forestry.level).toBe(40);
    expect(state.skills.forestry.xp).toBe(xpForLevel(40));
  });
});

/** Storage with a byte cap, throwing like a full browser quota does. */
class TinyStorage extends MemStorage {
  constructor(private cap: number) {
    super();
  }
  setItem(k: string, v: string) {
    const used = [...this.m].reduce((n, [key, val]) => n + (key === k ? 0 : val.length), 0);
    if (used + v.length > this.cap) throw new DOMException("quota", "QuotaExceededError");
    super.setItem(k, v);
  }
}

describe("full storage", () => {
  it("the save wins over the backup and broken copies", () => {
    const s = newGame(0);
    const size = sealState(s, 0).length;
    const mem = new TinyStorage(size * 2 + 200);
    mem.m.set(BROKEN_KEY, "x".repeat(size));
    const store = new SaveStore(mem);
    store.write(s, 0);
    s.gold = D(12345);
    // no room for both the backup and the new save: the spares go, the save lands
    expect(() => store.write(s, 1000)).not.toThrow();
    expect(inside(mem, SAVE_KEY).gold).toBe("12345");
  });

  it("still reports a save that can't fit at all", () => {
    const store = new SaveStore(new TinyStorage(10));
    expect(() => store.write(newGame(0), 0)).toThrow();
  });
});
