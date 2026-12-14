import type { GameState } from "../engine/state";
import { newGame } from "../engine/state";
import { migrate, CURRENT_VERSION } from "./migrations";
import { sanitizeSave, toSaveText } from "./schema";
import type { SaveIssue } from "./schema";
import { enforcePlausible } from "./integrity";
import { TamperError, isSealed, seal, unseal } from "./seal";

export const SAVE_KEY = "kindlewood.save";
export const BACKUP_KEY = "kindlewood.save.backup";
export const BROKEN_KEY = "kindlewood.save.broken";
/** Set once this device has written a sealed save; after that plain JSON is never trusted. */
export const SEALED_FLAG = "kindlewood.sealed";
/** Plain saves from before sealing still load until then, so existing players keep their game. */
export const LEGACY_UNTIL = Date.parse("2027-01-15T00:00:00Z");

/** The game's own save text, sealed for storage or export. */
export function sealState(state: GameState, now: number): string {
  return seal(toSaveText(state, now));
}

export interface ParsedSave {
  state: GameState;
  issues: SaveIssue[];
  notices: string[];
}

/** JSON text -> migrated, validated state. Throws only if the text isn't a JSON object at all. */
export function parseSaveText(text: string, now: number, prev?: GameState): ParsedSave {
  const raw: unknown = JSON.parse(text);
  const { save, from, newerThanGame } = migrate(raw);
  const notices: string[] = [];
  if (newerThanGame) notices.push(`This save is from a newer version (v${from}); loaded what this version understands.`);
  else if (from < CURRENT_VERSION) notices.push(`Save upgraded from v${from} to v${CURRENT_VERSION}.`);
  const { state, issues } = sanitizeSave(save, now, prev);
  issues.push(...enforcePlausible(state));
  return { state, issues, notices };
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

const TAMPERED = "it was changed outside the game";

export interface LoadOutcome extends ParsedSave {
  source: "save" | "backup" | "new" | "kept";
}

export class SaveStore {
  /** Exact text we last wrote (or loaded). Anything else in storage means someone edited it. */
  lastWrittenText: string | null = null;

  constructor(private storage: Storage = localStorage) {}

  read(key: string): string | null {
    try {
      return this.storage.getItem(key);
    } catch {
      return null;
    }
  }

  /** Stored text -> save JSON. Throws TamperError for anything the game didn't seal itself. */
  open(text: string, now: number): string {
    if (isSealed(text)) return unseal(text);
    if (this.read(SEALED_FLAG) || now > LEGACY_UNTIL) throw new TamperError();
    return text; // a plain save from before sealing; it gets sealed on the next write
  }

  private parseStored(text: string, now: number, prev?: GameState): ParsedSave {
    return parseSaveText(this.open(text, now), now, prev);
  }

  private isGood(text: string | null, now: number): boolean {
    if (!text) return false;
    try {
      const v = JSON.parse(this.open(text, now));
      return typeof v === "object" && v !== null && !Array.isArray(v);
    } catch {
      return false;
    }
  }

  private tryBackup(now: number, notices: string[]): LoadOutcome | null {
    const backup = this.read(BACKUP_KEY);
    if (!backup) return null;
    try {
      const p = this.parseStored(backup, now);
      return { ...p, notices: [...notices, ...p.notices], source: "backup" };
    } catch {
      return null;
    }
  }

  loadInitial(now: number): LoadOutcome {
    const text = this.read(SAVE_KEY);
    this.lastWrittenText = text;
    if (text === null) {
      const b = this.tryBackup(now, ["No save found, so the backup was restored."]);
      if (b) return b;
      return { state: newGame(now), issues: [], notices: [], source: "new" };
    }
    try {
      return { ...this.parseStored(text, now), source: "save" };
    } catch (e) {
      this.keepBroken(text);
      const why = e instanceof TamperError ? `Your save couldn't be used because ${TAMPERED}.` : `Your save couldn't be read (${errText(e)}). A copy was kept under "${BROKEN_KEY}".`;
      const b = this.tryBackup(now, [why + " Loaded the backup instead."]);
      if (b) return b;
      return { state: newGame(now), issues: [], notices: [why + " No usable backup, so a new game was started."], source: "new" };
    }
  }

  isExternallyChanged(): boolean {
    return this.read(SAVE_KEY) !== this.lastWrittenText;
  }

  /**
   * Pick up a save another tab wrote. Anything not sealed by the game (a devtools edit) is
   * thrown away: the running game is kept and written back over it.
   */
  loadExternal(now: number, prev: GameState): LoadOutcome {
    const text = this.read(SAVE_KEY);
    if (text === null) {
      this.lastWrittenText = null;
      return { state: prev, issues: [], notices: ["The save was removed from storage; the current game will be saved again."], source: "kept" };
    }
    try {
      const p = this.parseStored(text, now, prev);
      if (this.lastWrittenText && this.isGood(this.lastWrittenText, now)) this.setItem(BACKUP_KEY, this.lastWrittenText);
      this.lastWrittenText = text;
      return { ...p, source: "save" };
    } catch (e) {
      this.write(prev, now);
      const why = e instanceof TamperError ? TAMPERED : `it couldn't be read (${errText(e)})`;
      return { state: prev, issues: [], notices: [`The save in storage was ignored because ${why}. Your game carries on as it was.`], source: "kept" };
    }
  }

  /** Writes the game, rotating the previous good save into the backup slot. */
  write(state: GameState, now: number): void {
    this.writeText(sealState(state, now), now);
  }

  /** Replace the save with sealed text (a write or an import). Old save becomes the backup. */
  writeText(text: string, now: number): void {
    const stored = this.read(SAVE_KEY);
    if (stored && this.isGood(stored, now)) this.setItem(BACKUP_KEY, stored);
    this.setItem(SAVE_KEY, text);
    this.lastWrittenText = text;
    this.markSealed();
  }

  private markSealed(): void {
    try {
      if (!this.read(SEALED_FLAG)) this.storage.setItem(SEALED_FLAG, "1");
    } catch {
      /* full: the cutoff date still retires plain saves */
    }
  }

  restoreBackup(now: number): ParsedSave | null {
    const backup = this.read(BACKUP_KEY);
    if (!backup) return null;
    const p = this.parseStored(backup, now);
    const current = this.read(SAVE_KEY);
    this.setItem(SAVE_KEY, backup);
    if (current && this.isGood(current, now)) this.setItem(BACKUP_KEY, current);
    this.lastWrittenText = backup;
    return p;
  }

  private keepBroken(text: string): void {
    try {
      this.storage.setItem(BROKEN_KEY, text);
    } catch {
      /* storage full: nothing more we can do */
    }
  }

  /**
   * The save itself must land; the backup and broken copies are spares. If storage is full,
   * spares are skipped, and the save clears them out to make room before giving up.
   */
  private setItem(key: string, value: string): void {
    try {
      this.storage.setItem(key, value);
    } catch {
      if (key !== SAVE_KEY) return;
      this.storage.removeItem(BROKEN_KEY);
      this.storage.removeItem(BACKUP_KEY);
      this.storage.setItem(key, value); // still full: let the caller report it
    }
  }
}

// ---------- export / import ----------

/** Only saves the game sealed itself can come back in. */
export function decodeImport(input: string): string {
  const t = input.trim();
  if (!isSealed(t)) throw new Error("that isn't a save exported from Kindlewood");
  return t;
}
