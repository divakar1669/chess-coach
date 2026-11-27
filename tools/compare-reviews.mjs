import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { readGame, reviewBudgets, reviewGame } from '../extension/review.mjs';

// Use the same bundled engine and grading code as the Chrome panel.
function stockfish() {
  const file = fileURLToPath(new URL('../extension/stockfish/stockfish-18-lite-single.js', import.meta.url));
  const child = spawn(process.execPath, [file], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout });
  const worker = {
    postMessage(command) { child.stdin.write(`${command}\n`); },
    terminate() { lines.close(); child.kill(); },
  };
  lines.on('line', data => worker.onmessage?.({ data }));
  child.on('error', () => worker.onerror?.());
  child.stdin.on('error', () => worker.onerror?.());
  child.on('exit', () => worker.onerror?.());
  return worker;
}

const percent = (num, den) => den ? `${(100 * num / den).toFixed(1)}%` : 'n/a';
async function main() {
  const manifest = process.argv[2];
  if (!manifest) throw Error('Usage: node tools/compare-reviews.mjs path/to/references.json');
  const records = JSON.parse(await readFile(manifest, 'utf8'));
  if (!Array.isArray(records) || !records.length) throw Error('Provide at least one graded game.');
  const seen = new Set(), games = [];
  for (const { pgn, flaggedPlies } of records) {
    const game = readGame(await readFile(resolve(dirname(manifest), pgn), 'utf8'));
    const actual = new Set(flaggedPlies);
    if (!Array.isArray(flaggedPlies) || actual.size !== flaggedPlies.length ||
      flaggedPlies.some(i => !Number.isInteger(i) || i < 1 || i > game.moves.length)) {
      throw Error(`Invalid reference ply in ${pgn}. Count White's first move as 1 for a normal starting board.`);
    }
    const key = `${game.moves[0].before} ${game.moves.map(move => move.lan).join(' ')}`;
    if (seen.has(key)) throw Error(`Duplicate reference game: ${pgn}`);
    seen.add(key); games.push({ pgn, game, actual });
  }
  for (const [name, budget] of Object.entries(reviewBudgets)) {
    let tp = 0, fp = 0, fn = 0, total = 0;
    const start = performance.now();
    for (const { pgn, game, actual } of games) {
      const rows = await reviewGame(game, { worker: stockfish(), budget, signal: new AbortController().signal });
      const extra = [], missed = [];
      rows.forEach(({ grade }, i) => {
        const flagged = grade === 'Mistake' || grade === 'Blunder';
        if (flagged && actual.has(i + 1)) tp++;
        else if (flagged) { fp++; extra.push(i + 1); }
        else if (actual.has(i + 1)) { fn++; missed.push(i + 1); }
      });
      total += rows.length;
      console.log(`${name} ${pgn} · extra flags [${extra}] · missed flags [${missed}]`);
    }
    console.log(`${name} · ${games.length} games, ${total} plies, ${((performance.now() - start) / 1000).toFixed(1)} s`);
    console.log(`Precision ${percent(tp, tp + fp)} (${tp}/${tp + fp}) · Recall ${percent(tp, tp + fn)} (${tp}/${tp + fn})`);
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
