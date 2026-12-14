# Fastest Top-10 Word Frequency Sprint in Node

[![make.fun · u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/cryptocollectorid/top10-word-frequency-sprint/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/cryptocollectorid/top10-word-frequency-sprint/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Entry for the make.fun bounty above: read the only file in `/input`
(`<id>.in`), write the ten most frequent lowercase words to
`/output/<id>.out` as `<word> <count>` lines, count descending then word
lexicographically ascending. Lowest total CPU time wins.

## Approach

- One `fs.readFileSync` of the whole input, then a single byte scan over the
  Buffer — no regex, no `split`, no per-word string allocation. Bytes > 32
  are letters, bytes <= 32 are whitespace.
- Words of up to 6 letters are packed losslessly into a 30-bit integer
  (5 bits per letter), so short-word counting needs no string compare at
  all (and `constructor` is an ordinary key).
- Longer words use an xor/multiply hash seeded from the packed prefix,
  in an open-addressing hash table over typed arrays (key, `Uint32` count,
  representative offset) with Fibonacci slot hashing. On a key hit the
  actual bytes are compared against the representative occurrence, so
  engineered hash collisions can never merge distinct words.
- Top-10 selection finds the 10th-highest count first, then keeps every
  word above it plus the lexicographically smallest words tied at it —
  exact tie-breaking without sorting all distinct words.
- `package.json` only declares `"type": "module"` so Node parses `main.ts`
  as ESM directly instead of reparsing it. Standard library only.

## Run

```sh
node main.ts   # reads /input/<id>.in, writes /output/<id>.out
```

For local testing, `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` override the
input/output directories.

## License

MIT — see [LICENSE](LICENSE).
