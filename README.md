# Rubik's Cube Solver

[![make.fun · rubiks-cube-solver-01-run-20261129](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/ferryfantasi-create/rubiks-cube-solver/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/ferryfantasi-create/rubiks-cube-solver/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)

Entry for [Build the best Rubik's Cube solver, 29 November 2026](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129) on make.fun: a Kociemba two-phase solver in pure TypeScript, written from scratch, that answers all 10 cubes in one run.

## Approach

Herbert Kociemba's two-phase method (the same family as the public min2phase / Cube Explorer / cubejs solvers the bounty names):

- **Cube model** — cubie form (corner/edge permutation + orientation), facelet strings in Kociemba order.
- **Phase 1** searches into the subgroup G1 = ⟨U, D, R2, F2, L2, B2⟩ with twist (3⁷), flip (2¹¹) and slice (11,880) coordinates and pruning tables.
- **Phase 2** finishes inside G1 with corner/edge permutation coordinates (20,160 / 20,160 / 1,320 / 1,320) and two pruning tables, taking the max of both as the distance bound.
- **Search order** is the classic d1-major order: phase 1 at increasing depth, every G1 state finished by phase 2 from its lower bound up, keeping every shorter solution found until the node budget is spent.
- **Budget is node counts, never the clock** — 20,000,000 nodes per cube, so two runs write the same bytes. All pruning/move tables are built at startup (~1.5 s); nothing is read from outside the repo.

## Practice-set results (kit's practice set, official scorer)

| Budget / cube | Score | Solution lengths |
| --- | --- | --- |
| 2M nodes | 627,712 | 16, 22, 22, 21, 19, 20, 22, 19, 22, 21 |
| 5M nodes | 637,656 | 16, 21, 21, 21, 19, 20, 21, 19, 22, 21 |
| 10M nodes | 650,187 | 16, 21, 21, 21, 19, 20, 20, 19, 20, 21 |
| **20M nodes (this entry)** | **658,015** | **16, 21, 20, 21, 19, 20, 20, 19, 20, 20** |
| 50M nodes | 670,078 | 16, 20, 19, 20, 19, 20, 20, 19, 20, 20 |

House baseline two-phase 1.0.0 on the same set: **564,967** (21–22 moves). This entry beats it by ~93,000 points at the shipped budget. The 20M budget was chosen over 50M deliberately: the whole set takes ~10 s on the reference machine, so even a 3× slower grader CPU stays well inside the 60 s wall (a run past the wall earns nothing).

## Run

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Requires Node 22+ (TypeScript with erasable syntax only, no dependencies). `main.ts` reads `cube.txt` for each instance in `$MAKEFUN_INPUT_DIR` (default `/input`) and writes `solution.txt` (moves separated by spaces) under `$MAKEFUN_OUTPUT_DIR` (default `/output`).

## Files

- `main.ts` — entry point: reads the set, solves each cube, writes the answers.
- `solver.ts` — the solver: cube model, Kociemba coordinates, tables, search.
- `LICENSE` — MIT.

Referral code: njh43xrf
