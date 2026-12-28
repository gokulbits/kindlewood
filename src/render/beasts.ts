// Enemy looks: each named enemy is a body plan plus colours and features. creatures.ts sculpts the
// parts they call for, and the arena picks how each fights from `attack`.

export type Plan = "beast" | "lizard" | "wyrm" | "humanoid" | "spirit" | "golem" | "crawler";
export type EnemyAttack = "pounce" | "charge" | "bite" | "slam" | "cast" | "breath";
type Feature =
  | "longEars" | "pointEars" | "roundEars" | "tuftEars"
  | "puffTail" | "bushyTail" | "thinTail" | "shortTail"
  | "spines" | "bristles" | "stripes" | "spots" | "moss" | "shell" | "ribs"
  | "tusks" | "antlers" | "horns" | "wings" | "armor" | "thorns" | "cracks" | "roots";

export interface EnemyLook {
  plan: Plan;
  attack: EnemyAttack;
  color: string;
  accent: string;
  /** glow for eyes, cracks, spells and breath */
  magic?: string;
  /** drawn size relative to a wolf */
  size: number;
  /** body length vs width for beasts */
  long?: number;
  features: Feature[];
}

export const ENEMY_LOOKS: Record<string, EnemyLook> = {
  "Thornback Hare": { plan: "beast", attack: "pounce", color: "#a08a68", accent: "#5f7a3a", size: 0.7, long: 1.1, features: ["longEars", "puffTail", "spines"] },
  "Bramble Boar": { plan: "beast", attack: "charge", color: "#6b4a36", accent: "#3a2a1e", size: 0.95, long: 1.25, features: ["roundEars", "shortTail", "bristles", "tusks"] },
  "Briar Wolf": { plan: "beast", attack: "pounce", color: "#76706a", accent: "#4f6a34", size: 0.9, long: 1.35, features: ["pointEars", "bushyTail", "thorns"] },
  "Barrow Rat": { plan: "beast", attack: "bite", color: "#6a5f55", accent: "#d8a0a0", size: 0.6, long: 1.3, features: ["roundEars", "thinTail"] },
  "Moss Ghoul": { plan: "humanoid", attack: "slam", color: "#7a8a6e", accent: "#4f7a3a", magic: "#b8f07a", size: 0.95, features: ["moss", "ribs"] },
  "Grave Hound": { plan: "beast", attack: "pounce", color: "#4a4440", accent: "#2a2624", magic: "#9af07a", size: 0.95, long: 1.4, features: ["pointEars", "thinTail", "ribs"] },
  "Ash Lizard": { plan: "lizard", attack: "bite", color: "#8a6a58", accent: "#e0602a", magic: "#ff9a40", size: 0.85, features: ["spots"] },
  "Cinder Imp": { plan: "humanoid", attack: "cast", color: "#b8442a", accent: "#3a1a14", magic: "#ffb040", size: 0.65, features: ["horns", "wings"] },
  "Coal Golem": { plan: "golem", attack: "slam", color: "#3c3c42", accent: "#26262a", magic: "#ff8a30", size: 1.15, features: ["cracks"] },
  "Snow Lynx": { plan: "beast", attack: "pounce", color: "#e4ded2", accent: "#8a8278", size: 0.85, long: 1.3, features: ["tuftEars", "shortTail", "spots"] },
  "Frost Wight": { plan: "spirit", attack: "cast", color: "#cfe6f2", accent: "#7aa8c8", magic: "#a8e8ff", size: 0.95, features: [] },
  "Icefang Bear": { plan: "beast", attack: "charge", color: "#e6ecef", accent: "#9ab8c8", size: 1.25, long: 1.2, features: ["roundEars", "shortTail"] },
  "Crater Crawler": { plan: "crawler", attack: "bite", color: "#4e4270", accent: "#2a2240", magic: "#c8a8ff", size: 0.85, features: [] },
  "Star-eaten Stag": { plan: "beast", attack: "charge", color: "#8a7a96", accent: "#d8c8ff", magic: "#e8dcff", size: 1.1, long: 1.4, features: ["pointEars", "shortTail", "antlers", "spots"] },
  "Meteor Wyrm": { plan: "wyrm", attack: "breath", color: "#6a3a7a", accent: "#2e1a3a", magic: "#ff9a50", size: 1.3, features: ["wings", "horns", "spots"] },
  "Hollow Knight": { plan: "humanoid", attack: "slam", color: "#4c4e5a", accent: "#2a2a32", magic: "#c8a0ff", size: 1.0, features: ["armor"] },
  "Spire Wraith": { plan: "spirit", attack: "cast", color: "#5a3a7a", accent: "#2a1a3a", magic: "#d08aff", size: 1.0, features: [] },
  "Echo Drake": { plan: "wyrm", attack: "breath", color: "#4a2a6a", accent: "#1e1030", magic: "#c8a8ff", size: 1.3, features: ["wings", "horns"] },
  "Wildborn Stalker": { plan: "beast", attack: "pounce", color: "#4a5a3a", accent: "#22301a", magic: "#e8e070", size: 1.1, long: 1.45, features: ["pointEars", "thinTail", "stripes"] },
  "Rootbound Titan": { plan: "golem", attack: "slam", color: "#5e4e36", accent: "#3a2e1e", magic: "#9ae07a", size: 1.4, features: ["roots", "moss"] },
  "Feral Thornlord": { plan: "humanoid", attack: "slam", color: "#3e6a3a", accent: "#24401e", magic: "#e0f07a", size: 1.2, features: ["thorns", "horns"] },
  "Mossback Behemoth": { plan: "beast", attack: "charge", color: "#5a6a46", accent: "#3a4a2a", size: 1.4, long: 1.2, features: ["roundEars", "shortTail", "shell", "moss"] },
  Gloomhorn: { plan: "beast", attack: "charge", color: "#2e2c3a", accent: "#4a4660", magic: "#a8a0ff", size: 1.2, long: 1.35, features: ["horns", "shortTail", "pointEars"] },
};

const NAMES = Object.keys(ENEMY_LOOKS);
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "_");

/** Atlas frame for an enemy; names without a look borrow one, so new content never breaks. */
export function enemyFrame(name: string): string {
  if (ENEMY_LOOKS[name]) return `enemy_${slug(name)}`;
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `enemy_${slug(NAMES[h % NAMES.length])}`;
}

export function enemyLook(name: string): EnemyLook {
  return ENEMY_LOOKS[name] ?? ENEMY_LOOKS[NAMES[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 0) % NAMES.length]];
}

export function enemyFrames(): [string, EnemyLook][] {
  return NAMES.map((n) => [`enemy_${slug(n)}`, ENEMY_LOOKS[n]]);
}
