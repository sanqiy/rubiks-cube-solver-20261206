[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/sanqiy/rubiks-cube-solver-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/sanqiy/rubiks-cube-solver-20261206/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

# Rubik's Cube solver

A Kociemba two-phase solver for the make.fun bounty
`rubiks-cube-solver-01-run-20261206` ("Build the best Rubik's Cube solver,
6 December 2026"). One run answers all 10 cubes of a set, each with a
short move string in the half-turn metric.

## Run

```sh
MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=<out> node main.ts
```

It reads `<input>/<id>/cube.txt` (54-letter Kociemba facelet string) for
`i001`–`i010` and writes `<out>/<id>/solution.txt` for each. No
dependencies, no network, no model calls. The search is cut off by a fixed
node budget, never by the clock, so two runs write byte-identical output.

## How it works

- **Cubie model**: 8 corners (permutation + orientation) and 12 edges
  (permutation + orientation); the 18 face moves are built by composing
  the six quarter turns.
- **Coordinates**: phase 1 tracks corner twist (3^7), edge flip (2^11)
  and the combination of the 4 middle-slice edges among the 12 edge slots
  (C(12,4)); phase 2 tracks corner permutation (8!), the permutation of
  the 8 U/D edges (8!) and the permutation of the 4 slice edges (4!).
- **Pruning tables**: all move tables and five BFS pruning tables
  (twist×flip, twist×slice, flip×slice, corner×slice, edge×slice) are
  built from scratch at startup in ~1.3 s.
- **Search**: iterative deepening over phase 1 depths (up to 13 — the
  shortest total solution can route through a 13-move phase 1 prefix),
  each subgroup-H path tried in phase 2 by iterative deepening, with a
  per-path node cap so one bad H path cannot eat the budget. The first
  solution (≤ 22 moves) is found, then the solver keeps trying one move
  shorter while the node budget lasts. Solutions are tidied (merging
  same-face turns) and verified by replay before being written.
- **Budgeting**: a global 72M-node budget shared across the set, each
  cube getting a fair share of what is left, so no cube can starve a
  later one. At ~3M nodes/s the whole run takes ~27 s, far inside the
  60 s wall.

## Practice set results

Scored with the kit's own scorer on the practice set. House baseline
(make.fun two-phase 1.0.0): **585,405** (20–22 moves per cube).
This solver: **667,388** — average 19.7 moves, 10/10 solved.

| instance | moves | par | points |
|----------|------:|----:|-------:|
| i001 | 20 | 16 | 712 |
| i002 | 20 | 14 | 592 |
| i003 | 20 | 15 | 650 |
| i004 | 20 | 14 | 592 |
| i005 | 19 | 16 | 767.313 |
| i006 | 20 | 14 | 592 |
| i007 | 21 | 16 | 664.399 |
| i008 | 18 | 15 | 755.556 |
| i009 | 19 | 15 | 698.615 |
| i010 | 20 | 15 | 650 |
| **total** | **197** | | **667,388** |

Two consecutive runs on the practice set produced byte-identical
`/output` trees (`diff -r` clean); single-run wall time ~27 s.
