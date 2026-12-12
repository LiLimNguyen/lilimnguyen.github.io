// Forgiving answer matching for Deep Cut: accents, punctuation, plurals,
// a leading "the", and small typos are all let through.
import type { Prompt } from "./bank";

export interface Answer {
  name: string; // shown spelling
  tier: number; // 0 popular .. 4 rarest
  id: number;
}

export interface Matcher {
  answers: Answer[];
  find(guess: string): Answer | null;
}

export function norm(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\bst\.?\s/g, "saint ")
    .replace(/[^a-z0-9+#]+/g, " ")
    .trim()
    .replace(/^(the|a|an) /, "");
}

const squash = (s: string) => s.replace(/ /g, "");

function variants(s: string) {
  const out = new Set([s, squash(s)]);
  for (const v of [...out]) {
    if (v.endsWith("ies") && v.length > 4) out.add(v.slice(0, -3) + "y");
    if (v.endsWith("es") && v.length > 4) out.add(v.slice(0, -2));
    if (v.endsWith("s") && v.length > 3) out.add(v.slice(0, -1));
  }
  return [...out];
}

/** Edit distance where swapping two neighbouring letters counts as one typo. */
function lev(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
    }
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

export function matcher(p: Prompt): Matcher {
  const answers: Answer[] = [];
  const exact = new Map<string, Answer>();
  const keys: [string, Answer][] = [];
  p.tiers.forEach((group, tier) => {
    for (const entry of group.split("|")) {
      const spellings = entry.split("/");
      const a: Answer = { name: spellings[0], tier, id: answers.length };
      answers.push(a);
      for (const sp of spellings) {
        for (const v of variants(norm(sp))) {
          if (!exact.has(v)) exact.set(v, a);
          keys.push([v, a]);
        }
      }
    }
  });
  return {
    answers,
    find(guess) {
      const g = norm(guess);
      if (!g) return null;
      for (const v of variants(g)) {
        const hit = exact.get(v);
        if (hit) return hit;
      }
      const gs = squash(g);
      if (gs.length < 4) return null;
      const max = gs.length >= 9 ? 2 : 1;
      let best: Answer | null = null;
      let bestD = max + 1;
      let tie = false;
      for (const [k, a] of keys) {
        if (k.includes(" ")) continue;
        const d = lev(gs, k, max);
        if (d < bestD) {
          bestD = d;
          best = a;
          tie = false;
        } else if (d === bestD && best && a !== best) tie = true;
      }
      return bestD <= max && !tie ? best : null;
    },
  };
}
