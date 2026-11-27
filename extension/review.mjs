import { Chess } from './chess.js/chess.mjs';

const finishedResults = ['1-0', '0-1', '1/2-1/2'];
export const reviewBudgets = { quick: 100, standard: 350 };

export function readGame(pgn) {
  if (typeof pgn !== 'string' || !pgn.trim()) throw Error('The board has no finished game to review.');
  const chess = new Chess();
  try { chess.loadPgn(pgn.trim()); } catch { throw Error('Could not read the moves in this game. Open its completed replay and try again.'); }
  const headers = chess.getHeaders();
  if (headers.Variant && !/^(standard|chess|normal)$/i.test(headers.Variant)) throw Error('Choose a standard chess game.');
  const moves = chess.history({ verbose: true });
  if (!moves.length) throw Error('This game has no recorded moves.');
  let result = headers.Result;
  if (!finishedResults.includes(result)) {
    if (chess.isCheckmate()) result = chess.turn() === 'w' ? '0-1' : '1-0';
    else if (chess.isStalemate() || chess.isInsufficientMaterial()) result = '1/2-1/2';
    else throw Error('The PGN needs a finished result (1-0, 0-1 or 1/2-1/2).');
  }
  // Resignation and timeout leave the final board playable. Evaluate that board normally.
  let terminal = null;
  if (chess.isCheckmate()) terminal = { kind: 'mate', value: 0, points: 0 };
  else if (chess.isStalemate() || chess.isInsufficientMaterial() ||
      (result === '1/2-1/2' && (chess.isThreefoldRepetition() || chess.isDrawByFiftyMoves()))) {
    terminal = { kind: 'cp', value: 0, points: 0.5 };
  }
  return { headers, result, moves, terminal };
}

export function readScore(line) {
  if (!line.startsWith('info ') || /\b(?:upperbound|lowerbound)\b/.test(line)) return;
  const match = line.match(/\bscore (cp|mate) (-?\d+)\b/);
  if (!match) return;
  const kind = match[1], value = Number(match[2]);
  // A centipawn-to-chances approximation. All scores here are for the side to move.
  const points = kind === 'mate' ? Number(value > 0) : 1 / (1 + Math.exp(-0.00368208 * value));
  return { kind, value, points };
}

export function gradeMove(move, before, after) {
  const isBest = move.lan === before.best;
  const loss = isBest ? 0 : Math.max(0, before.points - (1 - after.points));
  let grade = 'Excellent';
  if (isBest) grade = 'Best';
  else if (loss >= 0.2) grade = 'Blunder';
  else if (loss >= 0.1) grade = 'Mistake';
  else if (loss >= 0.05) grade = 'Inaccuracy';
  else if (loss >= 0.02) grade = 'Good';
  return { move, before, after, loss, grade };
}

export function alternative(row) {
  const uci = row.before.best;
  if (!uci) return null;
  const board = new Chess(row.move.before);
  return board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
}

// A request has exactly one outstanding UCI command sequence. Each review owns its worker.
function exchange(worker, commands, accept, signal) {
  return new Promise((resolve, reject) => {
    function finish(fn, value) {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      worker.onmessage = worker.onerror = null;
      fn(value);
    }
    const abort = () => finish(reject, new DOMException('Review cancelled', 'AbortError'));
    const timer = setTimeout(() => finish(reject, Error('Stockfish stopped responding. Try running the review again.')), 30000);
    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = () => finish(reject, Error('Stockfish could not run. Reload the extension and retry.'));
    worker.onmessage = ({ data }) => {
      try {
        const result = accept(data.trim());
        if (result !== undefined) finish(resolve, result);
      } catch (error) { finish(reject, error); }
    };
    commands.forEach(command => worker.postMessage(command));
  });
}

export async function reviewGame(game, { worker, budget, verify = true, signal, onMove = () => {}, onVerify = () => {} }) {
  const rows = [], coordinates = game.moves.map(move => move.lan);
  const start = `position fen ${game.moves[0].before}`;
  async function evaluate(ply, time) {
    if (ply === coordinates.length && game.terminal) return game.terminal;
    const position = ply ? `${start} moves ${coordinates.slice(0, ply).join(' ')}` : start;
    let score;
    return exchange(worker, [position, `go movetime ${time}`], line => {
      if (line.startsWith('info ')) score = readScore(line) || score;
      if (!line.startsWith('bestmove ')) return;
      if (!score) throw Error('Stockfish returned a move without an evaluation. Run the review again.');
      return { ...score, best: line.split(/\s+/)[1] };
    }, signal);
  }
  try {
    await exchange(worker, ['uci'], line => line === 'uciok' ? true : undefined, signal);
    await exchange(worker, ['ucinewgame', 'isready'], line => line === 'readyok' ? true : undefined, signal);
    let before = await evaluate(0, budget);
    for (const [i, move] of game.moves.entries()) {
      const after = await evaluate(i + 1, budget);
      rows[i] = gradeMove(move, before, after);
      onMove(i, rows[i]);
      before = after;
    }
    if (verify) {
      const candidates = rows.map((row, i) => ({ loss: row.loss, i }))
        .filter(entry => entry.loss >= 0.05).sort((a, b) => b.loss - a.loss).slice(0, 3);
      const checked = new Map();
      for (const [index, { i }] of candidates.entries()) {
        onVerify(index + 1, candidates.length);
        for (const ply of [i, i + 1]) {
          if (!checked.has(ply)) checked.set(ply, await evaluate(ply, 750));
        }
        rows[i] = { ...gradeMove(game.moves[i], checked.get(i), checked.get(i + 1)), verified: true };
        onMove(i, rows[i]);
      }
    }
    return rows;
  } finally { worker.terminate(); }
}
