// Fastest Top-10 Word Frequency Sprint — Node 22, standard library only.
//
// Reads the only file in /input (<id>.in), writes the ten most frequent
// lowercase words to /output/<id>.out as "<word> <count>" lines, count
// descending then word lexicographically ascending.
//
// Approach (no regex, no split, no per-word string allocation):
//  - One fs.readFileSync of the whole input; a single byte scan over the
//    Buffer. Bytes > 32 are word letters, bytes <= 32 are whitespace, so
//    words straddling any offset are handled naturally.
//  - Words of <= 6 letters are packed losslessly into a 30-bit integer
//    (5 bits per letter, a=1..z=26; the leading group is non-zero, so the
//    length is recoverable and distinct short words never share a key).
//    That also makes the word "constructor" an ordinary key.
//  - Longer words get an xor/multiply hash (not FNV-1/1a, djb2, sdbm,
//    Java-31, multiplier-131 or MurmurHash3) seeded from the packed first
//    six letters, with the sign bit set to mark "long".
//  - Open-addressing hash table over typed arrays (key, Uint32 count,
//    start offset of a representative occurrence), Fibonacci slot hashing,
//    sized from the input and rehashed larger if distinct words demand it.
//    On a key hit for a long word the actual bytes are compared against
//    the representative occurrence in the input buffer, so engineered
//    hash collisions can never merge two different words; they only cost
//    extra probes. A list of occupied slots keeps selection proportional
//    to the number of distinct words, not the table size.
//  - Top-10 selection first finds the 10th-highest count, then keeps every
//    word above it plus the lexicographically smallest words tied at it,
//    so tie-breaking at the boundary is exact without sorting all words.
// MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR override the directories for
// local testing only; grading uses /input and /output.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

interface Table {
  keys: Int32Array;
  counts: Uint32Array;
  starts: Int32Array;
  slots: number[];
  distinct: number;
}

// Hot loop: kept closure-free so every table variable stays a local.
function countWords(buf: Buffer, n: number): Table {
  let cap = 1024;
  while (cap < n / 24 && cap < 4194304) cap <<= 1;
  let mask = cap - 1;
  let shift = 32 - Math.log2(cap);
  let keys = new Int32Array(cap);    // 0 = empty, >0 packed short, <0 long hash
  let counts = new Uint32Array(cap);
  let starts = new Int32Array(cap);  // representative occurrence offset
  const slots: number[] = [];
  let distinct = 0;
  let i = 0;
  while (i < n) {
    while (i < n && buf[i] <= 32) i++;
    if (i >= n) break;
    const start = i;
    let key = 0;
    let len = 0;
    let c = 0;
    while (len < 6 && i < n && (c = buf[i]) > 32) {
      key = (key << 5) | (c - 96);
      i++; len++;
    }
    if (i < n && buf[i] > 32) {
      // Long word: hash the rest, seeded by the packed prefix.
      let h = Math.imul(key ^ 0x9e3779b9, 0x85ebca6b);
      while (i < n && (c = buf[i]) > 32) {
        h = Math.imul(h ^ c, 0x9e3779b1);
        i++; len++;
      }
      key = h | -2147483648; // sign bit marks a long-word hash key
    }

    let idx = Math.imul(key, 2654435761) >>> shift;
    for (;;) {
      const k = keys[idx];
      if (k === 0) {
        if ((distinct + 1) * 10 > cap * 7) {
          // Grow: rehash into a table twice the size, rebuild slot list.
          const oldKeys = keys, oldCounts = counts, oldStarts = starts, oldCap = cap;
          cap <<= 1; mask = cap - 1; shift--;
          keys = new Int32Array(cap); counts = new Uint32Array(cap); starts = new Int32Array(cap);
          slots.length = 0;
          for (let s = 0; s < oldCap; s++) {
            const kk = oldKeys[s];
            if (kk === 0) continue;
            let j = Math.imul(kk, 2654435761) >>> shift;
            while (keys[j] !== 0) j = (j + 1) & mask;
            keys[j] = kk; counts[j] = oldCounts[s]; starts[j] = oldStarts[s];
            slots.push(j);
          }
          idx = Math.imul(key, 2654435761) >>> shift;
          continue;
        }
        keys[idx] = key; counts[idx] = 1; starts[idx] = start; distinct++;
        slots.push(idx);
        break;
      }
      if (k === key) {
        if (key > 0) { counts[idx]++; break; }
        // Long word: verify the actual bytes against the representative.
        const rs = starts[idx];
        let j = 0;
        while (j < len && buf[rs + j] === buf[start + j]) j++;
        if (j === len && (rs + len >= n || buf[rs + len] <= 32)) {
          counts[idx]++; break;
        }
      }
      idx = (idx + 1) & mask;
    }
  }
  return { keys, counts, starts, slots, distinct };
}

// Length of the word stored in a slot.
function slotLen(buf: Buffer, n: number, t: Table, idx: number): number {
  const k = t.keys[idx];
  if (k > 0) {
    return k < 32 ? 1 : k < 1024 ? 2 : k < 32768 ? 3
      : k < 1048576 ? 4 : k < 33554432 ? 5 : 6;
  }
  let e = t.starts[idx];
  while (e < n && buf[e] > 32) e++;
  return e - t.starts[idx];
}

// Lexicographic compare of two slots' words, bytewise in the buffer.
function lexCmp(buf: Buffer, n: number, t: Table, a: number, b: number): number {
  const as = t.starts[a], bs = t.starts[b];
  const al = slotLen(buf, n, t, a), bl = slotLen(buf, n, t, b);
  const m = al < bl ? al : bl;
  for (let j = 0; j < m; j++) {
    const d = buf[as + j] - buf[bs + j];
    if (d !== 0) return d;
  }
  return al - bl;
}

function topTen(buf: Buffer, n: number, t: Table): number[] {
  const { counts, slots, distinct } = t;
  if (distinct <= 10) return slots.slice();
  // 10th-highest count (multiset of the ten largest counts).
  const top: number[] = [];
  for (let s = 0; s < slots.length; s++) {
    const cnt = counts[slots[s]];
    if (top.length === 10 && cnt <= top[9]) continue;
    let p = top.length;
    top.push(cnt);
    while (p > 0 && top[p - 1] < cnt) { top[p] = top[p - 1]; p--; }
    top[p] = cnt;
    if (top.length > 10) top.length = 10;
  }
  const threshold = top[9];
  const above: number[] = [];
  const tied: number[] = [];
  for (let s = 0; s < slots.length; s++) {
    const idx = slots[s];
    if (counts[idx] > threshold) above.push(idx);
    else if (counts[idx] === threshold) tied.push(idx);
  }
  const fill = 10 - above.length;
  let picked: number[];
  if (tied.length <= fill) {
    picked = tied;
  } else {
    // Lexicographically smallest `fill` of the tied words (bounded list).
    picked = [];
    for (let s = 0; s < tied.length; s++) {
      const cand = tied[s];
      if (picked.length === fill && lexCmp(buf, n, t, cand, picked[fill - 1]) >= 0) continue;
      let p = picked.length;
      picked.push(cand);
      while (p > 0 && lexCmp(buf, n, t, cand, picked[p - 1]) < 0) {
        picked[p] = picked[p - 1]; p--;
      }
      picked[p] = cand;
      if (picked.length > fill) picked.length = fill;
    }
  }
  return above.concat(picked);
}

function main(): void {
  const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  const names = readdirSync(inDir);
  let name = names[0];
  for (let i = 0; i < names.length; i++) {
    if (names[i].endsWith('.in')) { name = names[i]; break; }
  }
  const buf = readFileSync(inDir + '/' + name);
  const n = buf.length;
  const t = countWords(buf, n);
  const chosen = topTen(buf, n, t);
  chosen.sort((a, b) => (t.counts[b] - t.counts[a]) || lexCmp(buf, n, t, a, b));
  let out = '';
  for (let s = 0; s < chosen.length; s++) {
    const idx = chosen[s];
    out += buf.toString('latin1', t.starts[idx], t.starts[idx] + slotLen(buf, n, t, idx))
      + ' ' + t.counts[idx] + '\n';
  }
  const id = name.endsWith('.in') ? name.slice(0, -3) : name;
  const outPath = outDir + '/' + id + '.out';
  try {
    writeFileSync(outPath, out);
  } catch {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(outPath, out);
  }
}

main();
