/**
 * PokéGrade engine: a PSA-style grade built from PSA's published grading standards
 * (https://www.psacard.com/resources/cardgradingstandards).
 *
 * Honest limits, also shown to the user:
 *  - PSA does not publish a formula. Its graders are people. This turns PSA's written standards into
 *    explicit rules, so the same inputs always give the same answer and every step can be explained.
 *  - Centering uses PSA's published ratios. Corners, edges and surface use PSA's wording
 *    (e.g. "slightest fraying on one or two corners" = 8) turned into counts of observed defects.
 *    Where PSA gives no number (back centering worse than 90/10) the rule is marked as an assumption.
 *  - The grade is limited by the WEAKEST category, as at PSA. There is one published exception:
 *    strong corners/print can offset marginal centering in the lower half of the scale.
 *  - Photos hide flaws, so each category carries a chance that the true state is worse than seen.
 *    Those chances are tunable assumptions, not measured statistics. No real PSA results have been
 *    used to calibrate them yet.
 */
import type { GradeOdds } from './gradeMath';

export type Borders = { left: number; right: number; top: number; bottom: number };
export type CornerCounts = { sharp: number; touch: number; fray: number; round: number; heavy: number; unclear: number };
export type EdgeCounts = { clean: number; speck: number; whitening: number; chip: number; rough: number; unclear: number };
export type Surface = {
  scratches: 'none' | 'hairline' | 'light' | 'several' | 'heavy';
  printLines: 'none' | 'faint' | 'clear';
  dents: 'none' | 'minor' | 'clear';
  creases: 'none' | 'light' | 'heavy';
  stains: 'none' | 'minor' | 'clear';
  gloss: 'full' | 'slight_loss' | 'noticeable_loss' | 'mostly_gone';
  backWhitening: 'none' | 'minor' | 'clear';
};

export type Observation = {
  front: Borders | null;
  back: Borders | null;
  /** 'measured' = the user typed the borders (more exact); 'ai' = read from the photo */
  centeringSource: 'measured' | 'ai';
  corners: CornerCounts;
  edges: EdgeCounts;
  surface: Surface;
  /** 0-1, how sure the photo reader says it is */
  confidence: number;
  /** number of close-up photos supplied */
  closeups: number;
  /** categories the photo reader said it could not judge, e.g. "surface" */
  cannotJudge: string[];
};

export type PartKey = 'centering' | 'corners' | 'edges' | 'surface';
export type Part = { key: PartKey; label: string; cap: number; detail: string; limiting: boolean };

export type Estimate = {
  /** most likely whole PSA grade */
  grade: number;
  /** 80% range */
  low: number;
  high: number;
  odds: GradeOdds;
  /** probability of each whole grade 1..10 */
  histogram: number[];
  parts: Part[];
  /** grade the card gets if everything is taken exactly as seen (no photo uncertainty) */
  asSeen: number;
  /** what to improve to reach the next grade up */
  nextUp: string[];
  /** every reason this card cannot be a PSA 10 (empty means nothing seen rules a 10 out) */
  blockers10: string[];
  centering: { front: string | null; back: string | null; frontShare: number | null; backShare: number | null };
};

/* ---------------- centering ---------------- */

const share = (a: number, b: number): number | null => {
  const t = a + b;
  if (!(t > 0) || a < 0 || b < 0) return null;
  return (Math.max(a, b) / t) * 100;
};

/** Worst side of one face, as the bigger side's percentage (50 = perfect). */
export function worstShare(b: Borders | null): number | null {
  if (!b) return null;
  const lr = share(b.left, b.right);
  const tb = share(b.top, b.bottom);
  if (lr == null && tb == null) return null;
  return Math.max(lr ?? 50, tb ?? 50);
}

export const ratioText = (s: number | null) => (s == null ? null : `${Math.round(s)}/${Math.round(100 - s)}`);

type Dist = [number, number][]; // [grade cap, probability]

/**
 * PSA centering for the FRONT. Published: 10 ≈ 55/45 to 60/40, 9 ≈ 60/40 to 65/35, 8 ≈ 65/35 to 70/30,
 * 7 ≈ 70/30 to 75/25, 6 = 80/20, 5 and 4 = 85/15, 3 and 2 = 90/10.
 * Between 55/45 and 60/40 PSA says a 10 is possible at the grader's discretion, so that band is split.
 */
export function frontCentering(s: number): Dist {
  if (s <= 55) return [[10, 1]];
  if (s <= 60) return [[10, 0.3], [9, 0.7]];
  if (s <= 65) return [[9, 1]];
  if (s <= 70) return [[8, 1]];
  if (s <= 75) return [[7, 1]];
  if (s <= 80) return [[6, 1]];
  if (s <= 85) return [[5, 1]];
  if (s <= 90) return [[3, 1]];
  return [[2, 1]];
}

/** PSA centering for the BACK: 10 needs 75/25, grades 9 down to 2 list 90/10. Worse than 90/10 is an assumption. */
export function backCentering(s: number): Dist {
  if (s <= 75) return [[10, 1]];
  if (s <= 90) return [[9, 1]];
  return [[4, 1]];
}

/* ---------------- corners, edges, surface ---------------- */

/** Corners: PSA 10 "four perfectly sharp"; 8 "slightest fraying on one or two corners"; 7 "slight fraying on some";
 *  6 "slightly graduated fraying"; 5 "very minor rounding"; 4 "slightly rounded"; 3 "some rounding"; 2 "accelerated rounding". */
export function cornersCap(c: CornerCounts): { cap: number; detail: string } {
  const touch = c.touch + c.unclear; // a corner that could not be judged is treated as a slight touch
  const worst = c.heavy ? 4 : c.round ? 3 : c.fray ? 2 : touch ? 1 : 0;
  const n = c.heavy + c.round + c.fray + touch;
  let cap = 10;
  if (worst === 1) cap = n === 1 ? 9 : n === 2 ? 8 : 7;
  else if (worst === 2) cap = n === 1 ? 8 : n <= 3 ? 7 : 6;
  else if (worst === 3) cap = n <= 2 ? 5 : 4;
  else if (worst === 4) cap = n <= 2 ? 3 : 2;
  const bits = [
    c.sharp && `${c.sharp} sharp`,
    touch && `${touch} with a slight touch of wear`,
    c.fray && `${c.fray} fraying`,
    c.round && `${c.round} rounded`,
    c.heavy && `${c.heavy} heavily worn`,
  ].filter(Boolean);
  return { cap, detail: bits.join(', ') || 'no corners read' };
}

/** Edges: 10 clean; 9 one minor flaw; 8 slight wear; 7 slightly rough; 6 very slight notching; 5 minor chipping. */
export function edgesCap(e: EdgeCounts): { cap: number; detail: string } {
  const speck = e.speck + e.unclear;
  const worst = e.rough ? 4 : e.chip ? 3 : e.whitening ? 2 : speck ? 1 : 0;
  const n = e.rough + e.chip + e.whitening + speck;
  let cap = 10;
  if (worst === 1) cap = n === 1 ? 9 : 8;
  else if (worst === 2) cap = n === 1 ? 8 : n === 2 ? 7 : 6;
  else if (worst === 3) cap = n <= 2 ? 5 : 4;
  else if (worst === 4) cap = n <= 2 ? 3 : 2;
  const bits = [
    e.clean && `${e.clean} clean`,
    speck && `${speck} with a tiny speck`,
    e.whitening && `${e.whitening} with whitening`,
    e.chip && `${e.chip} chipped`,
    e.rough && `${e.rough} rough`,
  ].filter(Boolean);
  return { cap, detail: bits.join(', ') || 'no edges read' };
}

/** Surface: each flaw has its own cap from PSA's wording; two or more "one minor flaw" items push a 9 down. */
export function surfaceCap(s: Surface): { cap: number; detail: string } {
  const flaws: { cap: number; text: string }[] = [];
  const add = (cap: number, text: string) => flaws.push({ cap, text });
  if (s.scratches === 'hairline') add(9, 'hairline scratch');
  if (s.scratches === 'light') add(7, 'light scratches');
  if (s.scratches === 'several') add(5, 'several scratches');
  if (s.scratches === 'heavy') add(3, 'heavy scratching');
  if (s.printLines === 'faint') add(9, 'faint print line');
  if (s.printLines === 'clear') add(7, 'clear print line');
  if (s.dents === 'minor') add(8, 'minor dent or indent');
  if (s.dents === 'clear') add(5, 'clear dent or indent');
  if (s.creases === 'light') add(4, 'light crease');
  if (s.creases === 'heavy') add(2, 'heavy crease');
  if (s.stains === 'minor') add(9, 'slight stain');
  if (s.stains === 'clear') add(5, 'clear stain');
  if (s.gloss === 'slight_loss') add(7, 'slight gloss loss');
  if (s.gloss === 'noticeable_loss') add(5, 'noticeable gloss loss');
  if (s.gloss === 'mostly_gone') add(3, 'gloss mostly gone');
  if (s.backWhitening === 'minor') add(9, 'slight whitening on the back');
  if (s.backWhitening === 'clear') add(7, 'clear whitening on the back');
  let cap = flaws.length ? Math.min(...flaws.map((f) => f.cap)) : 10;
  const minor = flaws.filter((f) => f.cap === 9).length;
  if (cap === 9 && minor >= 4) cap = 7;
  else if (cap === 9 && minor >= 2) cap = 8;
  return { cap, detail: flaws.length ? flaws.map((f) => f.text).join(', ') : 'no flaws seen' };
}

/** PSA's lowest-category rule, plus its note that strong corners/print can offset marginal centering in the lower half. */
export function combine(cen: number, cor: number, edg: number, sur: number): number {
  const others = Math.min(cor, edg, sur);
  let g = Math.min(cen, others);
  if (cen < others && g <= 5 && others - cen >= 2) g = cen + 1;
  return g;
}

/* ---------------- uncertainty ---------------- */

const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

/** Chance the true state is worse than the photos show (assumption, see the file header). */
function hiddenFlawChance(part: 'corners' | 'edges' | 'surface', o: Observation): number {
  const base = { corners: 0.18, edges: 0.22, surface: 0.3 }[part];
  let p = base * (1.6 - clamp(o.confidence, 0, 1));
  if (o.closeups > 0) p *= 0.65;
  if (o.cannotJudge.some((t) => t.toLowerCase().includes(part.slice(0, 4)))) p *= 1.4;
  return clamp(p, 0.05, 0.6);
}

function withHidden(cap: number, p: number): Dist {
  const d: Dist = [[cap, 1 - p - p / 3]];
  d.push([Math.max(1, cap - 1), p]);
  d.push([Math.max(1, cap - 2), p / 3]);
  return d;
}

function centeringDist(o: Observation): Dist {
  const f = worstShare(o.front);
  // Nobody measured it: assume a spread of outcomes instead of a perfect card (an assumption, shown as "not measured").
  if (f == null) return [[10, 0.35], [9, 0.3], [8, 0.2], [7, 0.1], [6, 0.05]];
  const b = worstShare(o.back);
  const offs: [number, number][] = o.centeringSource === 'measured' ? [[-1, 0.2], [0, 0.6], [1, 0.2]] : [[-4, 0.1], [-2, 0.2], [0, 0.4], [2, 0.2], [4, 0.1]];
  const out = new Map<number, number>();
  for (const [df, wf] of offs) {
    const fd = frontCentering(clamp(f + df, 50, 100));
    const bds: [Dist, number][] = b == null ? [[[[10, 1]], 1]] : offs.map(([ob, wb]) => [backCentering(clamp(b + ob, 50, 100)), wb]);
    for (const [bd, wb] of bds) {
      for (const [fc, pf] of fd) for (const [bc, pb] of bd) {
        const cap = Math.min(fc, bc);
        out.set(cap, (out.get(cap) ?? 0) + wf * wb * pf * pb);
      }
    }
  }
  return [...out.entries()];
}

/**
 * The PSA 10 gate. A 10 needs everything perfect at once, so each of these on its own rules it out.
 * Whitening is the clearest: white showing along a dark border or at a corner means it cannot be a 10.
 */
export function blockers10(o: Observation, fs: number | null, bs: number | null): string[] {
  const out: string[] = [];
  const s = o.surface;
  if (fs != null && fs > 60) out.push(`Front centering is ${ratioText(fs)}. A 10 needs about 55/45, and 60/40 at best.`);
  else if (fs != null && fs > 55) out.push(`Front centering is ${ratioText(fs)}. That is borderline for a 10 and PSA may give a 9.`);
  if (bs != null && bs > 75) out.push(`Back centering is ${ratioText(bs)}. A 10 needs 75/25 or better.`);
  const c = o.corners;
  if (c.fray + c.round + c.heavy) out.push(`${c.fray + c.round + c.heavy} corner(s) show whitening, fraying or rounding. Any whitening on a corner rules out a PSA 10.`);
  if (c.touch) out.push(`${c.touch} corner(s) show a slight touch of white. A 10 needs all four perfectly sharp.`);
  if (c.unclear) out.push(`${c.unclear} corner(s) could not be seen clearly, so a perfect corner cannot be confirmed.`);
  const e = o.edges;
  if (e.whitening) out.push(`${e.whitening} edge(s) show whitening. Whitening on an edge rules out a PSA 10 (it caps this card at PSA 8 or lower).`);
  if (e.chip + e.rough) out.push(`${e.chip + e.rough} edge(s) are chipped or rough.`);
  if (e.speck) out.push(`${e.speck} edge(s) have a tiny white speck. That is enough to miss a 10.`);
  if (e.unclear) out.push(`${e.unclear} edge(s) could not be seen clearly, so clean edges cannot be confirmed.`);
  if (s.backWhitening !== 'none') out.push('There is whitening on the back. That rules out a PSA 10.');
  if (s.scratches !== 'none') out.push(`Scratches on the surface (${s.scratches}).`);
  if (s.printLines !== 'none') out.push(`A ${s.printLines} print line.`);
  if (s.dents !== 'none') out.push(`A ${s.dents} dent or indent.`);
  if (s.creases !== 'none') out.push(`A ${s.creases} crease.`);
  if (s.stains !== 'none') out.push(`A ${s.stains} stain.`);
  if (s.gloss !== 'full') out.push('The card has lost some of its original gloss.');
  return out;
}

/* ---------------- main ---------------- */

const NEED_FRONT: Record<number, string> = { 10: '55/45', 9: '65/35 (60/40 is safer)', 8: '70/30', 7: '75/25', 6: '80/20', 5: '85/15', 4: '85/15', 3: '90/10' };
const NEED_TEXT: Record<'corners' | 'edges' | 'surface', Record<number, string>> = {
  corners: { 10: 'All four corners perfectly sharp.', 9: 'At most one corner with a slight touch of wear.', 8: 'At most two corners with the slightest fraying.' },
  edges: { 10: 'Edges clean on all four sides.', 9: 'At most one tiny speck on an edge.', 8: 'Only slight wear on the edges.' },
  surface: { 10: 'Surface flawless, with full original gloss.', 9: 'One minor flaw at most (a hairline scratch, faint print line or slight stain).', 8: 'Minor flaws only, no more than one or two.' },
};

export function estimate(o: Observation): Estimate {
  const fs = worstShare(o.front);
  const bs = worstShare(o.back);
  const cenD = centeringDist(o);
  const frontSeen = fs == null ? 10 : Math.min(...frontCentering(fs).map((d) => d[0]));
  const cenAsSeen = Math.min(frontSeen, bs == null ? 10 : backCentering(bs)[0][0]);
  const cor = cornersCap(o.corners);
  const edg = edgesCap(o.edges);
  const sur = surfaceCap(o.surface);
  const asSeen = combine(cenAsSeen, cor.cap, edg.cap, sur.cap);

  const hist = new Array(11).fill(0);
  const dc = withHidden(cor.cap, hiddenFlawChance('corners', o));
  const de = withHidden(edg.cap, hiddenFlawChance('edges', o));
  const ds = withHidden(sur.cap, hiddenFlawChance('surface', o));
  for (const [a, pa] of cenD) for (const [b, pb] of dc) for (const [c, pc] of de) for (const [d, pd] of ds) {
    hist[combine(a, b, c, d)] += pa * pb * pc * pd;
  }
  const histogram = hist.slice(1);
  const total = histogram.reduce((n, v) => n + v, 0) || 1;
  const prob = histogram.map((v) => v / total);

  let grade = 1;
  prob.forEach((v, i) => {
    if (v > prob[grade - 1]) grade = i + 1;
  });
  let cum = 0;
  let low = 1;
  let high = 10;
  for (let g = 1; g <= 10; g++) {
    cum += prob[g - 1];
    if (cum >= 0.1) {
      low = g;
      break;
    }
  }
  cum = 0;
  for (let g = 10; g >= 1; g--) {
    cum += prob[g - 1];
    if (cum >= 0.1) {
      high = g;
      break;
    }
  }
  const odds: GradeOdds = {
    g10: prob[9],
    g9: prob[8],
    g8: prob[7],
    g7: prob[6],
    low: prob.slice(0, 6).reduce((n, v) => n + v, 0),
  };

  const minCap = Math.min(cenAsSeen, cor.cap, edg.cap, sur.cap);
  const cenDetail = fs == null ? 'not measured' : `front ${ratioText(fs)}${bs != null ? `, back ${ratioText(bs)}` : ''}`;
  const parts: Part[] = [
    { key: 'centering', label: 'Centering', cap: cenAsSeen, detail: cenDetail, limiting: cenAsSeen === minCap && minCap < 10 },
    { key: 'corners', label: 'Corners', cap: cor.cap, detail: cor.detail, limiting: cor.cap === minCap && minCap < 10 },
    { key: 'edges', label: 'Edges', cap: edg.cap, detail: edg.detail, limiting: edg.cap === minCap && minCap < 10 },
    { key: 'surface', label: 'Surface', cap: sur.cap, detail: sur.detail, limiting: sur.cap === minCap && minCap < 10 },
  ];

  const nextUp: string[] = [];
  const target = Math.min(10, asSeen + 1);
  if (asSeen < 10) {
    for (const p of parts) {
      if (p.cap >= target) continue;
      if (p.key === 'centering') nextUp.push(`Centering: the front would need to be about ${NEED_FRONT[target] ?? NEED_FRONT[9]} or better for a PSA ${target}. Centering cannot be fixed, so this one only matters when choosing which cards to submit.`);
      else nextUp.push(`${p.label}: for a PSA ${target}: ${NEED_TEXT[p.key][target] ?? NEED_TEXT[p.key][8]}`);
    }
  }
  return {
    grade,
    low,
    high,
    odds,
    histogram: prob,
    parts,
    asSeen,
    nextUp,
    blockers10: blockers10(o, fs, bs),
    centering: { front: ratioText(fs), back: ratioText(bs), frontShare: fs, backShare: bs },
  };
}

/* ---------------- reading the photo reader's answer ---------------- */

const n0 = (v: any) => (typeof v === 'number' && v >= 0 && isFinite(v) ? Math.floor(v) : 0);
const pick = <T extends string>(v: any, allowed: readonly T[], fallback: T): T => (allowed.includes(v) ? (v as T) : fallback);
const border = (b: any): Borders | null => {
  if (!b) return null;
  const v = (k: string) => (typeof b[k] === 'number' && b[k] >= 0 ? b[k] : NaN);
  const out = { left: v('left'), right: v('right'), top: v('top'), bottom: v('bottom') };
  return Object.values(out).some((x) => isNaN(x)) ? null : out;
};

/** Turns the photo reader's JSON into an Observation. Anything missing or odd is treated cautiously. */
export function observationFromRead(r: any, closeups: number, measured?: { front: Borders | null; back: Borders | null }): Observation {
  const c = r?.corners ?? {};
  const e = r?.edges ?? {};
  const s = r?.surface ?? {};
  const corners: CornerCounts = { sharp: n0(c.sharp), touch: n0(c.touch), fray: n0(c.fray), round: n0(c.round), heavy: n0(c.heavy), unclear: n0(c.unclear) };
  const edges: EdgeCounts = { clean: n0(e.clean), speck: n0(e.speck), whitening: n0(e.whitening), chip: n0(e.chip), rough: n0(e.rough), unclear: n0(e.unclear) };
  // the reader must account for 4 corners and 4 edges; anything unaccounted for is "unclear", never "sharp"
  const missC = Math.max(0, 4 - Object.values(corners).reduce((n, v) => n + v, 0));
  const missE = Math.max(0, 4 - Object.values(edges).reduce((n, v) => n + v, 0));
  corners.unclear += missC;
  edges.unclear += missE;
  const frontAi = border(r?.centering?.front);
  const backAi = border(r?.centering?.back);
  const useMeasured = !!(measured && (measured.front || measured.back));
  return {
    front: useMeasured ? measured!.front ?? frontAi : frontAi,
    back: useMeasured ? measured!.back ?? backAi : backAi,
    centeringSource: useMeasured ? 'measured' : 'ai',
    corners,
    edges,
    surface: {
      scratches: pick(s.scratches, ['none', 'hairline', 'light', 'several', 'heavy'] as const, 'none'),
      printLines: pick(s.printLines, ['none', 'faint', 'clear'] as const, 'none'),
      dents: pick(s.dents, ['none', 'minor', 'clear'] as const, 'none'),
      creases: pick(s.creases, ['none', 'light', 'heavy'] as const, 'none'),
      stains: pick(s.stains, ['none', 'minor', 'clear'] as const, 'none'),
      gloss: pick(s.gloss, ['full', 'slight_loss', 'noticeable_loss', 'mostly_gone'] as const, 'full'),
      backWhitening: pick(s.backWhitening, ['none', 'minor', 'clear'] as const, 'none'),
    },
    confidence: typeof r?.confidence === 'number' ? clamp(r.confidence, 0, 1) : 0.5,
    closeups,
    cannotJudge: Array.isArray(r?.cannotJudge) ? r.cannotJudge.map(String) : [],
  };
}
