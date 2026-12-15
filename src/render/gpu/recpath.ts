// A Path2D that remembers how it was built, so the GPU canvas can replay it. Real canvases
// still take it as a normal Path2D.

export type PathCmd =
  | ["m", number, number]
  | ["l", number, number]
  | ["q", number, number, number, number]
  | ["b", number, number, number, number, number, number]
  | ["a", number, number, number, number, number, boolean]
  | ["e", number, number, number, number, number, number, number, boolean]
  | ["r", number, number, number, number]
  | ["z"];

const Base: typeof Path2D = typeof Path2D === "undefined" ? (class {} as unknown as typeof Path2D) : Path2D;

export class RecPath extends Base {
  cmds: PathCmd[] = [];

  moveTo(x: number, y: number): void {
    this.cmds.push(["m", x, y]);
    super.moveTo?.(x, y);
  }
  lineTo(x: number, y: number): void {
    this.cmds.push(["l", x, y]);
    super.lineTo?.(x, y);
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    this.cmds.push(["q", cx, cy, x, y]);
    super.quadraticCurveTo?.(cx, cy, x, y);
  }
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void {
    this.cmds.push(["b", c1x, c1y, c2x, c2y, x, y]);
    super.bezierCurveTo?.(c1x, c1y, c2x, c2y, x, y);
  }
  arc(x: number, y: number, r: number, a0: number, a1: number, ccw = false): void {
    this.cmds.push(["a", x, y, r, a0, a1, ccw]);
    super.arc?.(x, y, r, a0, a1, ccw);
  }
  ellipse(x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw = false): void {
    this.cmds.push(["e", x, y, rx, ry, rot, a0, a1, ccw]);
    super.ellipse?.(x, y, rx, ry, rot, a0, a1, ccw);
  }
  rect(x: number, y: number, w: number, h: number): void {
    this.cmds.push(["r", x, y, w, h]);
    super.rect?.(x, y, w, h);
  }
  closePath(): void {
    this.cmds.push(["z"]);
    super.closePath?.();
  }
}
