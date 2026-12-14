// Counter gear worn by the arena fighter. Each piece is painted in the fighter sprite's own
// frame (facing +x), on a slightly bigger canvas so capes and lanterns can hang past the body.

type Painter = (g: CanvasRenderingContext2D, w: number, h: number) => void;

/** Overlay canvas size; the 28px fighter sits in its middle. */
export const WEAR_SIZE = 38;
const W = 28;
const CX = (WEAR_SIZE - W) / 2 + W * 0.45;
const CY = WEAR_SIZE / 2;

/** Pieces that go under the body (feet, cape); the rest are drawn over it. */
export const WEAR_UNDER = new Set(["thornproof_boots", "wildwalker_boots", "ember_cloak"]);

/** Where a piece glows, relative to the overlay's centre, and in what colour. */
export const WEAR_GLOW: Record<string, { x: number; y: number; color: string; r: number }> = {
  barrow_lantern: { x: CX - 2 - WEAR_SIZE / 2, y: CY - 12.5 - WEAR_SIZE / 2, color: "255,200,110", r: 9 },
  star_glass_charm: { x: CX - 1 - WEAR_SIZE / 2, y: CY + 8.5 - WEAR_SIZE / 2, color: "200,225,255", r: 6 },
  warding_talisman: { x: CX - 7.5 - WEAR_SIZE / 2, y: 0, color: "190,130,255", r: 7 },
  ember_cloak: { x: CX - 9 - WEAR_SIZE / 2, y: 0, color: "255,120,60", r: 5 },
};

function boot(g: CanvasRenderingContext2D, x: number, y: number, leather: string, sole: string): void {
  g.fillStyle = sole;
  g.beginPath();
  g.ellipse(x, y, 4.8, 3, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = leather;
  g.beginPath();
  g.ellipse(x - 0.3, y, 4.1, 2.5, 0, 0, Math.PI * 2);
  g.fill();
  // toe shine
  g.fillStyle = "rgba(255,255,255,0.25)";
  g.beginPath();
  g.ellipse(x + 1.8, y - 0.7, 1.2, 0.6, 0, 0, Math.PI * 2);
  g.fill();
}

// fighting stance: lead foot forward on the sword side, back foot behind
const FEET: [number, number][] = [
  [CX + 7.5, CY + 8.5],
  [CX - 7.5, CY - 8.5],
];

const thornproofBoots: Painter = (g) => {
  for (const [x, y] of FEET) {
    boot(g, x, y, "#6a4428", "#2e1c10");
    // copper studs against the thorns
    g.fillStyle = "#e09a5a";
    for (const d of [-1.8, 0, 1.8]) {
      g.beginPath();
      g.arc(x + d, y + (d === 0 ? -1.3 : 1.2), 0.55, 0, Math.PI * 2);
      g.fill();
    }
  }
};

const wildwalkerBoots: Painter = (g) => {
  for (const [x, y] of FEET) {
    boot(g, x, y, "#3f7a52", "#1e3a26");
    // a leaf bound over the toe and a twist of vine
    g.fillStyle = "#8fd08a";
    g.beginPath();
    g.ellipse(x + 1.6, y, 1.6, 0.8, 0.4, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#a8e09a";
    g.lineWidth = 0.5;
    g.beginPath();
    g.moveTo(x - 2.5, y - 1.5);
    g.quadraticCurveTo(x - 0.5, y + 1.8, x + 1, y - 1);
    g.stroke();
  }
};

const emberCloak: Painter = (g) => {
  // hangs from both shoulders and flares out behind
  const path = () => {
    g.beginPath();
    g.moveTo(CX + 1, CY - 9.5);
    g.quadraticCurveTo(CX - 5, CY - 12.5, CX - 9.5, CY - 10);
    g.quadraticCurveTo(CX - 11.5, CY, CX - 9.5, CY + 10);
    g.quadraticCurveTo(CX - 5, CY + 12.5, CX + 1, CY + 9.5);
    g.quadraticCurveTo(CX - 3, CY, CX + 1, CY - 9.5);
  };
  const grad = g.createLinearGradient(CX + 1, CY, CX - 11, CY);
  grad.addColorStop(0, "#7a1e12");
  grad.addColorStop(0.6, "#b8361e");
  grad.addColorStop(1, "#d8542a");
  path();
  g.fillStyle = grad;
  g.fill();
  // folds
  g.strokeStyle = "rgba(60,10,4,0.45)";
  g.lineWidth = 0.7;
  for (const dy of [-6, 0, 6]) {
    g.beginPath();
    g.moveTo(CX - 4, CY + dy * 0.8);
    g.quadraticCurveTo(CX - 7, CY + dy * 1.1, CX - 10, CY + dy * 1.3);
    g.stroke();
  }
  // glowing hem
  path();
  g.strokeStyle = "#ffb050";
  g.lineWidth = 0.8;
  g.stroke();
  g.fillStyle = "#ffd27a";
  for (const [x, y] of [[CX - 9.5, CY - 6], [CX - 10.8, CY + 2], [CX - 9, CY + 7], [CX - 6, CY - 10]]) {
    g.beginPath();
    g.arc(x, y, 0.6, 0, Math.PI * 2);
    g.fill();
  }
};

const furGloves: Painter = (g) => {
  for (const s of [-1, 1]) {
    const x = CX + W * 0.22;
    const y = CY + s * W * 0.2;
    // fur cuff round the wrist, then the glove over the hand
    g.fillStyle = "#e8dcc8";
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 2 + (i / 5 - 0.5) * 2.4;
      g.beginPath();
      g.arc(x - 2.6 + Math.cos(a + Math.PI / 2) * 0.6, y + Math.sin(a) * 2.6, 1.3, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "#5a3e26";
    g.beginPath();
    g.arc(x, y, 2.9, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#86603c";
    g.beginPath();
    g.arc(x + 0.6, y - 0.6, 1.5, 0, Math.PI * 2);
    g.fill();
  }
};

const barrowLantern: Painter = (g) => {
  const x = CX - 2;
  const y = CY - 12.5;
  // strap from the belt
  g.strokeStyle = "#3a2a1a";
  g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(CX + 1, CY - 7);
  g.lineTo(x + 0.5, y + 2);
  g.stroke();
  g.fillStyle = "#5a4024";
  g.fillRect(x - 2.6, y - 3, 5.2, 6);
  g.fillStyle = "#ffd070";
  g.fillRect(x - 1.8, y - 2.2, 3.6, 4.4);
  g.fillStyle = "#fff4c8";
  g.fillRect(x - 0.7, y - 1.2, 1.4, 2.2);
  g.fillStyle = "#8a6a3a";
  g.fillRect(x - 3, y - 3.4, 6, 1);
  g.fillRect(x - 3, y + 2.6, 6, 1);
  g.strokeStyle = "#8a6a3a";
  g.lineWidth = 0.7;
  g.beginPath();
  g.arc(x, y + 3.8, 1.4, 0, Math.PI);
  g.stroke();
};

const starGlassCharm: Painter = (g) => {
  const x = CX - 1;
  const y = CY + 8.5;
  // fine chain round the neck
  g.strokeStyle = "rgba(220,230,255,0.8)";
  g.lineWidth = 0.4;
  g.beginPath();
  g.moveTo(CX + 2.5, CY + 4.5);
  g.quadraticCurveTo(CX + 1, CY + 8, x + 1.5, y - 1);
  g.stroke();
  g.fillStyle = "#e8f0ff";
  g.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r = i % 2 === 0 ? 2.8 : 1.2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
  g.fill();
  g.strokeStyle = "#8ab8ff";
  g.lineWidth = 0.4;
  g.stroke();
};

const wardingTalisman: Painter = (g) => {
  const x = CX - 7.5;
  const y = CY;
  // cord over both shoulders, disc hanging down the back
  g.strokeStyle = "#2a1a3a";
  g.lineWidth = 0.6;
  g.beginPath();
  g.moveTo(CX - 1, CY - 4.5);
  g.lineTo(x + 1.5, y - 2);
  g.moveTo(CX - 1, CY + 4.5);
  g.lineTo(x + 1.5, y + 2);
  g.stroke();
  g.fillStyle = "#4a2a6a";
  g.beginPath();
  g.arc(x, y, 3.4, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#9a6ad8";
  g.beginPath();
  g.arc(x, y, 2.6, 0, Math.PI * 2);
  g.fill();
  // a rune scratched in
  g.strokeStyle = "#f0e0ff";
  g.lineWidth = 0.5;
  g.beginPath();
  g.moveTo(x - 1.2, y - 1.4);
  g.lineTo(x + 1.2, y);
  g.lineTo(x - 1.2, y + 1.4);
  g.moveTo(x - 1.4, y);
  g.lineTo(x + 0.4, y);
  g.stroke();
};

const painters: Record<string, Painter> = {
  thornproof_boots: thornproofBoots,
  barrow_lantern: barrowLantern,
  ember_cloak: emberCloak,
  fur_gloves: furGloves,
  star_glass_charm: starGlassCharm,
  warding_talisman: wardingTalisman,
  wildwalker_boots: wildwalkerBoots,
};

export function wearFrames(): [string, Painter][] {
  // painters work in sprite units; the atlas canvas is at its own resolution
  return Object.entries(painters).map(([id, p]) => [
    `wear_${id}`,
    (g, w, h) => {
      g.save();
      g.scale(w / WEAR_SIZE, h / WEAR_SIZE);
      p(g, WEAR_SIZE, WEAR_SIZE);
      g.restore();
    },
  ]);
}
