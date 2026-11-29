import type { ArtKind, Measurements } from "./types";

// Garment body-measurement charts in cm. Kids sizes reuse the adult letters but map to kid measurements.
type Chart = { cols: string[]; rows: Record<string, number[]>; key: keyof Measurements };
const TOPS: Chart = { cols: ["Chest", "Waist", "Length"], key: "chest", rows: { XS: [84, 72, 66], S: [90, 78, 68], M: [96, 84, 70], L: [102, 90, 72], XL: [108, 96, 74], XXL: [116, 104, 76] } };
const BOTTOMS: Chart = { cols: ["Waist", "Hips", "Inseam"], key: "waist", rows: { XS: [68, 88, 76], S: [74, 94, 78], M: [80, 100, 80], L: [86, 106, 81], XL: [92, 112, 82], XXL: [100, 120, 82] } };
const DRESS: Chart = { cols: ["Bust", "Waist", "Hips"], key: "chest", rows: { XS: [80, 62, 86], S: [86, 68, 92], M: [92, 74, 98], L: [98, 80, 104], XL: [104, 86, 110], XXL: [112, 94, 118] } };
const KIDS: Chart = { cols: ["Age", "Chest", "Height"], key: "height", rows: { XS: [4, 56, 104], S: [6, 60, 116], M: [8, 64, 128], L: [10, 68, 140] } };
// Chest-inch kidswear sizes; age is the lower bound of the usual age band.
const KIDS_NUM: Chart = { cols: ["Age (yrs)", "Chest", "Height"], key: "height", rows: { 22: [2, 56, 92], 24: [3, 61, 104], 26: [5, 66, 116], 28: [7, 71, 128], 30: [9, 76, 140], 32: [11, 81, 150], 34: [13, 86, 156], 36: [14, 91, 160], 38: [15, 97, 164], 40: [16, 102, 168] } };
/** Shopper-friendly age band for a chest-inch kids size ("28" → "7–8 Y"). */
export const KID_AGE: Record<string, string> = { 22: "2–3 Y", 24: "3–4 Y", 26: "5–6 Y", 28: "7–8 Y", 30: "9–10 Y", 32: "11–12 Y", 34: "13–14 Y", 36: "14–15 Y", 38: "15–16 Y", 40: "16 Y+" };
/** Products sized in chest inches (22, 24 …) are kidswear regardless of category. */
export const isKidSized = (sizes: readonly string[]) => sizes.some((s) => /^\d+$/.test(s));

export function chartFor(kind: ArtKind, kids = false, sizes?: readonly string[]): Chart | null {
  if (sizes && isKidSized(sizes)) return { ...KIDS_NUM, rows: Object.fromEntries(Object.entries(KIDS_NUM.rows).filter(([k]) => sizes.includes(k))) };
  if (kids) return KIDS;
  if (["pants", "shorts", "skirt"].includes(kind)) return BOTTOMS;
  if (kind === "dress") return DRESS;
  if (["tee", "shirt", "hoodie", "jacket"].includes(kind)) return TOPS;
  return null;
}

/** Smallest size whose garment measurement covers the body measurement plus fit ease. */
export function recommendSize(kind: ArtKind, m: Measurements, kids = false, sizes?: readonly string[]) {
  const c = chartFor(kind, kids, sizes);
  const v = c && m[c.key];
  if (!c || typeof v !== "number") return null;
  const idx = c.key === "height" ? 2 : 0;
  const ease = c.key === "height" ? 0 : m.fit === "slim" ? -2 : m.fit === "relaxed" ? 4 : 0;
  return Object.entries(c.rows).find(([, r]) => r[idx] >= v + ease)?.[0] ?? Object.keys(c.rows).at(-1)!;
}
