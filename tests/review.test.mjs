import assert from 'node:assert/strict';
import { test } from 'node:test';
import { whiteEvaluation, moveAtPoint } from '../extension/review-graph.mjs';
import { alternative, gradeMove, readGame, readScore, reviewGame } from '../extension/review.mjs';

test('PGN main line, resignation and checkmate', () => {
  const game = readGame('1. e4 (1. d4 d5) e5 2. Nf3 1-0');
  assert.deepEqual(game.moves.map(move => move.san), ['e4', 'e5', 'Nf3']);
  assert.equal(game.terminal, null);
  assert.throws(() => readGame('1. e4 *'), /finished result/);
  assert.throws(() => readGame('1-0'), /no recorded moves/);
  assert.throws(() => readGame('[Variant "Chess960"]\n\n1. e4 1-0'), /standard chess/);
  const mate = readGame('1. f3 e5 2. g4 Qh4# *');
  assert.equal(mate.result, '0-1');
  assert.equal(mate.terminal.points, 0);
});

test('supports Black to move from FEN and promotion alternatives', () => {
  const game = readGame('[FEN "7k/8/8/8/8/8/p7/5K2 b - - 0 36"]\n[SetUp "1"]\n\n36... a1=Q+ 0-1');
  const row = gradeMove(game.moves[0], { best: 'a2a1n', points: 0.95 }, { points: 0.8 });
  assert.equal(row.grade, 'Blunder');
  assert.equal(alternative(row).san, 'a1=N');
});

test('rates both sides from the mover’s perspective and treats an engine match as Best', () => {
  const { moves } = readGame('1. e4 e5 1/2-1/2');
  for (const move of moves) {
    assert.equal(gradeMove(move, { points: 0.8 }, { points: 0.35 }).grade, 'Mistake');
    assert.equal(gradeMove(move, { points: 0.4 }, { points: 0.2 }).grade, 'Excellent');
    assert.equal(gradeMove(move, { best: move.lan, points: 0.99 }, { points: 1 }).grade, 'Best');
  }
  assert.equal(readScore('info depth 3 score cp 130 upperbound pv a2a4'), undefined);
  assert.equal(readScore('info depth 10 score cp 0 pv e2e4').points, 0.5);
  assert.equal(readScore('info depth 2 score mate -1 pv e2e4').points, 0);
});

test('a repetition draw on the recorded main line is scored as drawn', () => {
  const game = readGame('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 1/2-1/2');
  assert.equal(game.terminal.points, 0.5);
});

test('cancelling before engine startup finishes releases the worker', async () => {
  const controller = new AbortController();
  const worker = { postMessage() {}, terminate() { this.terminated = true; } };
  const pending = reviewGame(readGame('1. e4 1-0'), { worker, budget: 100, signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(worker.terminated, true);
});

test('the graph keeps centipawns and forced mate on White’s scale across turns', () => {
  const evaluate = (kind, value, whiteToMove) => whiteEvaluation(readScore(`info score ${kind} ${value}`), whiteToMove);
  assert.deepEqual(evaluate('cp', 84, false), { pawns: -0.84, text: '-0.84' });
  assert.deepEqual(evaluate('cp', 745, true), { pawns: 7.45, text: '+7.45' });
  assert.deepEqual(evaluate('mate', -2, false), { pawns: Infinity, text: 'White mate in 2' });
  assert.deepEqual(evaluate('mate', 0, true), { pawns: -Infinity, text: 'Black mates' });
  assert.equal(evaluate('cp', 0, false).text, '0.00');
});

test('the timeline maps clicks to the same moves as partial results arrive', () => {
  assert.equal(moveAtPoint(0, 7, 1), 0);
  assert.equal(moveAtPoint(0.5, 7, 2), 1);
  assert.equal(moveAtPoint(0.5, 7, 6), 3);
  assert.equal(moveAtPoint(0.5, 7, 7), 3);
  assert.equal(moveAtPoint(1, 7, 7), 6);
  assert.equal(moveAtPoint(1, 1, 1), 0);
});
