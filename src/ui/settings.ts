import { clock } from "../clock";
import { h } from "./dom";
import type { Game } from "../game";
import type { Panel } from "./panels";
import { fmt, fmtTime } from "../engine/num";
import type { Notation } from "../engine/num";
import { SAVE_KEY, BACKUP_KEY } from "../save/storage";
import { modal } from "./modal";
import { toast } from "./toast";
import { strayAbout } from "../engine/dog";
import { computeMods, offlineCapHours } from "../engine/modifiers";
import { QUALITY_NAMES, graphics } from "../render/quality";
import type { Pick } from "../render/quality";
import { canInstall, canKeepStorage, installed, keepStorage, offlineReady, promptInstall, storageKept } from "../pwa";

export class SettingsPanel implements Panel {
  el = h("div", { class: "panel-body" });
  private dogNote = h("p", { class: "small muted" });
  private dogBtn = h("button", { class: "btn", onclick: () => { this.game.askName(); } }) as HTMLButtonElement;
  private dogCard = h("section", { class: "card", hidden: true }, h("h3", {}, "The dog"), this.dogNote, this.dogBtn);
  private stats = h("dl", { class: "stats" });
  private notation: HTMLSelectElement;
  private floating: HTMLInputElement;
  private particles: HTMLInputElement;
  private gfx: HTMLSelectElement;
  private gfxAuto = h("option", { value: "auto" }, "Auto");
  private gfxNote = h("p", { class: "small muted" });
  private lastStats = 0;
  private appNote = h("p", { class: "small muted" });
  private keepBtn = h("button", { class: "btn", hidden: true, onclick: () => { void keepStorage().then(() => this.update(true)); } }, "Keep my save safe") as HTMLButtonElement;
  private installBtn = h("button", { class: "btn btn-primary", hidden: true, onclick: () => { void promptInstall().then(() => this.update(true)); } }, "Install Kindlewood") as HTMLButtonElement;

  constructor(private game: Game) {
    this.notation = h(
      "select",
      { onchange: () => { game.state.settings.notation = this.notation.value as Notation; } },
      h("option", { value: "letters" }, "Short (1.2K, 3.4M … aa, ab)"),
      h("option", { value: "scientific" }, "Scientific (1.23e45)"),
    );
    this.floating = h("input", { type: "checkbox", onchange: () => { game.state.settings.floatingText = this.floating.checked; } });
    this.particles = h("input", { type: "checkbox", onchange: () => { game.state.settings.particles = this.particles.checked; } });

    this.gfx = h(
      "select",
      { onchange: () => { graphics.setPick(this.gfx.value === "auto" ? "auto" : (Number(this.gfx.value) as Pick)); this.showGfx(); } },
      this.gfxAuto,
      h("option", { value: "2" }, "High"),
      h("option", { value: "1" }, "Balanced"),
      h("option", { value: "0" }, "Low"),
    ) as HTMLSelectElement;
    graphics.onChange(() => this.showGfx());
    this.showGfx();

    const exportArea = h("textarea", { class: "code", rows: 6, readOnly: true, placeholder: "Press Export to see your save." }) as HTMLTextAreaElement;
    const importArea = h("textarea", { class: "code", rows: 4, placeholder: "Paste a save exported from Kindlewood" }) as HTMLTextAreaElement;
    const importErr = h("p", { class: "error small" });

    this.el.append(
      h(
        "section",
        { class: "card" },
        h("h3", {}, "Display"),
        h("label", { class: "field" }, "Number format ", this.notation),
        h("label", { class: "field" }, this.floating, " Floating numbers"),
        h("label", { class: "field" }, this.particles, " Particles"),
        h("label", { class: "field" }, "Graphics ", this.gfx),
        this.gfxNote,
      ),
      this.dogCard,
      h("section", { class: "card" }, h("h3", {}, "App"), this.appNote, h("div", { class: "btn-row" }, this.installBtn, this.keepBtn)),
      h(
        "section",
        { class: "card" },
        h("h3", {}, "Save"),
        h(
          "p",
          { class: "small muted" },
          "Your save is plain JSON in localStorage under ",
          h("code", {}, SAVE_KEY),
          ", with the previous version in ",
          h("code", {}, BACKUP_KEY),
          ". Edit it in devtools, then press Reload. Bad values get fixed, not crashed on.",
        ),
        h(
          "div",
          { class: "btn-row" },
          h("button", { class: "btn", onclick: () => { game.saveNow(); toast("Saved", "good", undefined, 1500); } }, "Save now"),
          h("button", { class: "btn", onclick: () => game.reloadFromStorage() }, "Reload save from storage"),
          h("button", {
            class: "btn",
            onclick: () => modal("Restore backup?", "The current save and backup swap places, so you can undo this too.", [
              { label: "Cancel" },
              { label: "Restore", kind: "primary", run: () => game.restoreBackup() },
            ]),
          }, "Restore backup"),
        ),
      ),
      h(
        "section",
        { class: "card" },
        h("h3", {}, "Export / import"),
        h("p", { class: "small muted" }, "Saves are sealed: you can move one to another device, but a save that's been edited won't load."),
        h(
          "div",
          { class: "btn-row" },
          h("button", { class: "btn", onclick: () => { exportArea.value = game.exportText(); exportArea.select(); } }, "Export"),
          h("button", {
            class: "btn",
            onclick: async () => {
              if (!exportArea.value) exportArea.value = game.exportText();
              try {
                await navigator.clipboard.writeText(exportArea.value);
                toast("Copied to clipboard", "good", undefined, 1500);
              } catch {
                exportArea.select();
                toast("Couldn't reach the clipboard; the text is selected so you can copy it.", "warn");
              }
            },
          }, "Copy"),
          h("button", {
            class: "btn",
            onclick: () => {
              const blob = new Blob([game.exportText()], { type: "text/plain" });
              const a = h("a", { href: URL.createObjectURL(blob), download: `kindlewood-save-${new Date().toISOString().slice(0, 10)}.txt` });
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            },
          }, "Download save"),
        ),
        exportArea,
        importArea,
        importErr,
        h("button", {
          class: "btn",
          onclick: () => {
            if (!importArea.value.trim()) return;
            const err = game.importText(importArea.value);
            importErr.textContent = err ? `Import failed: ${err}` : "";
            if (!err) importArea.value = "";
          },
        }, "Import"),
      ),
      h("section", { class: "card" }, h("h3", {}, "Stats"), this.stats),
      h(
        "section",
        { class: "card danger-zone" },
        h("h3", {}, "Hard reset"),
        h("p", { class: "small muted" }, "Starts over from nothing. Your current save moves to the backup slot first."),
        h("button", {
          class: "btn btn-danger",
          onclick: () => modal("Start a new game?", "All gold, levels and upgrades go back to zero. The old save is kept as the backup until the next autosave.", [
            { label: "Cancel" },
            { label: "Reset everything", kind: "danger", run: () => game.hardReset() },
          ]),
        }, "Hard reset"),
      ),
    );
    this.sync();
    game.onReplace(() => this.sync());
  }

  private showGfx(): void {
    this.gfx.value = String(graphics.pick);
    this.gfxAuto.textContent = `Auto (${QUALITY_NAMES[graphics.governor.tier]})`;
    this.gfxNote.textContent =
      graphics.pick === "auto"
        ? "Auto picks the level that keeps the map smooth on this device. Lower levels drop the glass blur behind this panel, draw at a lower resolution and update station art less often."
        : "Kept for this device only, not in your save.";
  }

  /** Copy settings from state into the controls (after load/import). */
  sync(): void {
    const st = this.game.state.settings;
    this.notation.value = st.notation;
    this.floating.checked = st.floatingText;
    this.particles.checked = st.particles;
  }

  update(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastStats < 1000) return;
    this.lastStats = now;
    const { name } = this.game.state.dog;
    this.dogCard.hidden = !name && !strayAbout(this.game.state);
    this.dogNote.textContent = name ? `${name} sits by whatever's waiting for you. Tap ${name} on the map to see what it is.` : "A stray is watching your fire from the edge of the trees.";
    this.dogBtn.textContent = name ? "Change the name" : "Take it in";
    this.installBtn.hidden = !canInstall();
    const app = installed() ? "Installed as an app." : canInstall() ? "Install it to play from your home screen or desktop like any other app." : "";
    const off = offlineReady ? "Everything is cached, so it plays with no connection." : "Offline play turns on once the game is served from a built copy (it's off in development).";
    const kept =
      storageKept === true
        ? "The browser has agreed to keep your save, even when space runs low."
        : canKeepStorage()
          ? "The browser may clear your save if it runs low on space or you stay away a long time. Keep it safe, and export a copy now and then."
          : "";
    this.keepBtn.hidden = storageKept === true || !canKeepStorage();
    this.appNote.textContent = `${app} ${off} ${kept}`.trim();
    const s = this.game.state;
    const n = s.settings.notation;
    const rows: [string, string][] = [
      ["Lifetime gold", fmt(s.stats.lifetimeGold, n)],
      ["Clicks", fmt(s.stats.clicks, n)],
      ["Items crafted", fmt(Math.floor(s.stats.crafts), n)],
      ["Time played", fmtTime(s.stats.playSeconds)],
      ["Offline time counted", fmtTime(s.stats.offlineSeconds)],
      ["Offline cap", `${offlineCapHours(computeMods(s))}h`],
      ["Fights won", fmt(Math.floor(s.stats.kills), n)],
      ["Relics found", fmt(s.stats.relicsFound, n)],
      ["Trials won", fmt(s.stats.trialsWon, n)],
      ["Rekindles", fmt(s.prestige.rekindles, n)],
      ["Embers earned, all glades", fmt(s.stats.lifetimeEmbers, n)],
      ["Replants", fmt(s.grove.replants, n)],
      ["Heartseeds earned", fmt(s.grove.seedsEarned, n)],
      ["Started", new Date(s.createdAt).toLocaleDateString()],
      ["Camp time", `${clock.date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}, ${clock.trusted ? "from the internet" : "from this device (offline)"}`],
    ];
    this.stats.replaceChildren(...rows.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]));
  }
}
