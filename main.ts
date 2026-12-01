// Entry point: node /bot/main.ts — answers every instance in /input, writes /output.
// A Kociemba two-phase solver (solver.ts), written from scratch. One run answers
// all 10 cubes inside the 60 s wall; the budget is node counts, never the clock,
// so two runs write the same bytes.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName, solve } from './solver.ts';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Node budget per cube: 20,000,000 nodes. At ~23M nodes/s the whole set takes
// ~10 s on the reference machine; even a 3x slower CPU stays well inside the
// 60 s wall. Practice set at this budget: score 658,015 (baseline 564,967).
const NODES_PER_CUBE = 20000000;

for (const id of readdirSync(I).sort()) {
  const cube = Cube.fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const { moves } = solve(cube, { nodes: NODES_PER_CUBE });
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (moves ?? []).map(moveName).join(' ') + '\n');
}
