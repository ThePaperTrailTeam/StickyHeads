// Compares a guess with the name on the note.

export type Verdict = 'correct' | 'close' | 'wrong';

// Makes a name simple: no accents, lower case, no punctuation,
// single spaces, and no first "the".
export function normalize(text: string): string {
  const plain = text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return plain.replace(/^the /, '');
}

// The Damerau-Levenshtein distance (optimal string alignment).
// A swap of two letters that are next to each other counts as 1.
export function distance(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i++) d[i]![0] = i;
  for (let j = 0; j < cols; j++) d[0]![j] = j;
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, d[i - 2]![j - 2]! + 1);
      }
      d[i]![j] = best;
    }
  }
  return d[a.length]![b.length]!;
}

// The number of typos that still count as correct, from the length of the name.
export function typoLimit(length: number): number {
  if (length < 4) return 0;
  if (length < 8) return 1;
  return 2;
}

export function judge(guess: string, answer: string): Verdict {
  const g = normalize(guess);
  const a = normalize(answer);
  if (g.length === 0 || a.length === 0) return 'wrong';

  const gTight = g.replace(/ /g, '');
  const aTight = a.replace(/ /g, '');
  if (gTight === aTight) return 'correct';

  const limit = typoLimit(aTight.length);
  const d = distance(gTight, aTight);
  if (d <= limit) return 'correct';

  const words = a.split(' ');
  if (words.length > 1 && words.some((w) => w.length >= 3 && distance(w, gTight) <= typoLimit(w.length))) {
    return 'close';
  }
  if (aTight.length >= 4 && d === limit + 1) return 'close';
  return 'wrong';
}
