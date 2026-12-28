// The light through the day. A handful of hours were mixed by eye; everything between is a blend.

type Rgb = [number, number, number];

export interface Sky {
  /** what the shaded side and the sunny side of the picture are multiplied by */
  shade: Rgb;
  sunny: Rgb;
  /** sunlight's own colour */
  sun: Rgb;
  /** ground mist, 0 to 1 */
  mist: number;
  /** how low the sun is: 0 high noon, 1 on the horizon */
  low: number;
}

const HOURS: [number, Sky][] = [
  [0, { shade: [0.86, 0.94, 1], sunny: [0.92, 0.97, 1], sun: [0.75, 0.85, 1], mist: 0.12, low: 0.6 }],
  [4.6, { shade: [0.84, 0.92, 1], sunny: [0.95, 0.95, 1], sun: [0.95, 0.78, 0.78], mist: 0.45, low: 1 }],
  [6.2, { shade: [0.7, 0.81, 1], sunny: [0.98, 0.95, 0.94], sun: [1, 0.78, 0.66], mist: 0.9, low: 1 }],
  [7.6, { shade: [0.8, 0.89, 1], sunny: [1, 0.98, 0.93], sun: [1, 0.86, 0.68], mist: 0.5, low: 0.7 }],
  [9.8, { shade: [0.92, 0.96, 1], sunny: [1, 1, 0.98], sun: [1, 0.94, 0.8], mist: 0.05, low: 0.2 }],
  [12.5, { shade: [0.95, 0.98, 1], sunny: [1, 1, 0.98], sun: [1, 0.96, 0.86], mist: 0, low: 0 }],
  [15.5, { shade: [0.93, 0.95, 0.98], sunny: [1, 0.99, 0.94], sun: [1, 0.9, 0.7], mist: 0, low: 0.25 }],
  [17.4, { shade: [0.84, 0.83, 0.92], sunny: [1, 0.95, 0.78], sun: [1, 0.76, 0.44], mist: 0.05, low: 0.75 }],
  [18.8, { shade: [0.72, 0.68, 0.86], sunny: [1, 0.89, 0.64], sun: [1, 0.64, 0.28], mist: 0.14, low: 1 }],
  [20.2, { shade: [0.72, 0.76, 0.98], sunny: [0.92, 0.82, 0.9], sun: [0.9, 0.55, 0.5], mist: 0.22, low: 1 }],
  [21.6, { shade: [0.86, 0.94, 1], sunny: [0.92, 0.97, 1], sun: [0.75, 0.85, 1], mist: 0.12, low: 0.6 }],
  [24, { shade: [0.86, 0.94, 1], sunny: [0.92, 0.97, 1], sun: [0.75, 0.85, 1], mist: 0.12, low: 0.6 }],
];

export function skyAt(hour: number): Sky {
  const i = Math.max(1, HOURS.findIndex(([h]) => h >= hour));
  const [h0, a] = HOURS[i - 1];
  const [h1, b] = HOURS[i];
  const k = (hour - h0) / (h1 - h0);
  const mix = (x: number, y: number) => x + (y - x) * k;
  const mix3 = (x: Rgb, y: Rgb): Rgb => [mix(x[0], y[0]), mix(x[1], y[1]), mix(x[2], y[2])];
  return { shade: mix3(a.shade, b.shade), sunny: mix3(a.sunny, b.sunny), sun: mix3(a.sun, b.sun), mist: mix(a.mist, b.mist), low: mix(a.low, b.low) };
}

/** What the light map darkens to: `d` runs 0 by day to 1 in the dead of night, through violet. */
export function gloom(d: number): number {
  const mid = Math.sin(Math.min(1, d) * Math.PI) * 0.5;
  const c = (day: number, night: number, dusk: number) => Math.round(Math.min(255, day + (night - day) * d + dusk * mid));
  return (c(255, 84, 10) << 16) | (c(255, 100, -18) << 8) | c(255, 156, 12);
}
