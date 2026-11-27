import { readGame, reviewBudgets, reviewGame, alternative } from './review.mjs';

const el = id => document.getElementById(id);
const hostOrigin = location.ancestorOrigins[0];
const run = el('review-run'), pgn = el('review-pgn'), mode = el('review-mode');
const verify = el('review-verify'), choices = el('review-moves'), progress = el('review-progress');
let boardId, available = false, pending, controller, sequence = 0, pageSource = false;
let rows = [], selected = 0, showBest = false;

function sourceChanged() {
  const imported = el('import-box').open && pgn.value.trim();
  el('review-source-note').textContent = imported ? 'Source · Pasted game' : available
    ? 'Source · Finished game on this board' : 'Open a finished game or paste its PGN below.';
  run.disabled = !controller && !imported && !available;
}

function cancel() {
  sequence++;
  pending?.reject(new DOMException('Review cancelled', 'AbortError'));
  controller?.abort();
  controller = null;
  run.textContent = 'Review game';
  pgn.disabled = mode.disabled = verify.disabled = false;
  progress.hidden = true;
  sourceChanged();
}

function clearResults() {
  rows = []; selected = 0; showBest = false;
  choices.replaceChildren();
  el('review-results').hidden = true;
}

function requestGame(id) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Could not read the board. Paste the finished PGN instead.')), 5000);
    pending = { id, resolve, reject, timeout };
    parent.postMessage({ type: 'read-review', requestId: id, gameId: boardId }, hostOrigin);
  }).finally(() => {
    if (pending?.id === id) { clearTimeout(pending.timeout); pending = null; }
  });
}

window.addEventListener('message', ({ source, origin, data }) => {
  if (source !== parent || origin !== hostOrigin) return;
  if (data?.type === 'review-source' && pending && pending.id === data.requestId) {
    if (data.gameId === boardId && typeof data.pgn === 'string') pending.resolve(data.pgn);
    else pending.reject(Error('The game changed. Open the finished replay or paste its PGN.'));
  }
  if (data?.type !== 'position') return;
  if (pageSource && (boardId !== data.gameId || !data.reviewAvailable)) {
    cancel(); clearResults(); pageSource = false;
    el('review-status').textContent = '';
  }
  if (available !== !!data.reviewAvailable || boardId !== data.gameId) {
    boardId = data.gameId; available = !!data.reviewAvailable; sourceChanged();
  }
});

function notation(move) {
  return `${move.before.split(' ')[5]}${move.color === 'w' ? '.' : '…'} ${move.san}`;
}
function flagged(row) { return row.grade === 'Mistake' || row.grade === 'Blunder'; }

function drawBoard(move, label) {
  const board = el('review-board'), cells = document.createDocumentFragment();
  const ranks = move.after.split(' ')[0].split('/');
  ranks.forEach((rank, r) => {
    [...rank.replace(/\d/g, digit => '.'.repeat(Number(digit)))].forEach((piece, f) => {
      const square = String.fromCharCode(97 + f) + (8 - r);
      const cell = document.createElement('span');
      if ((r + f) % 2) cell.classList.add('dark');
      if (square === move.from || square === move.to) cell.classList.add('marked');
      if (piece !== '.') {
        const image = new Image();
        image.alt = '';
        image.src = `pieces/${piece === piece.toUpperCase() ? 'w' : 'b'}${piece.toUpperCase()}.png`;
        cell.append(image);
      }
      cells.append(cell);
    });
  });
  board.replaceChildren(cells);
  board.setAttribute('aria-label', `${label} ${move.san}, ${move.from} to ${move.to}. White at the bottom.`);
}

function whiteEval(score, whiteToMove) {
  const value = whiteToMove ? score.value : -score.value;
  if (score.kind === 'mate') {
    const whiteWinning = whiteToMove === (score.points === 1);
    return value === 0 ? `${whiteWinning ? 'White' : 'Black'} mates` : `${whiteWinning ? 'W' : 'B'} mate in ${Math.abs(value)}`;
  }
  return `${value > 0 ? '+' : ''}${(value / 100).toFixed(2)}`;
}

function renderMove() {
  const row = rows[selected];
  if (!row) return;
  const best = alternative(row);
  choices.value = String(selected);
  el('review-prev').disabled = selected === 0;
  el('review-next').disabled = selected + 1 === rows.length;
  el('review-grade').textContent = row.grade;
  el('review-grade').dataset.flag = flagged(row);
  el('review-eval').textContent = `Played · White eval ${whiteEval(row.before, row.move.color === 'w')} → ${whiteEval(row.after, row.move.color === 'b')}${row.verified ? ' · Rechecked' : ''}`;
  el('review-played').textContent = `Played ${row.move.san}`;
  el('review-best').textContent = best ? `Best ${best.san}` : 'Best unavailable';
  el('review-best').disabled = !best;
  el('review-played').setAttribute('aria-pressed', String(!showBest));
  el('review-best').setAttribute('aria-pressed', String(showBest));
  drawBoard(showBest && best ? best : row.move, showBest ? 'Engine alternative' : 'Played');
}

function selectMove(index) {
  if (index < 0 || index >= rows.length) return;
  selected = index; showBest = false; renderMove();
}

function updateRow(index, row) {
  rows[index] = row;
  if (!choices.options[index]) choices.add(new Option('', String(index)));
  choices.options[index].text = `${notation(row.move)} · ${row.grade}`;
  for (const [color, id] of [['w', 'white-accuracy'], ['b', 'black-accuracy']]) {
    const side = rows.filter(r => r.move.color === color);
    const sum = side.reduce((total, r) => total + Math.exp(-4 * r.loss), 0);
    el(id).textContent = side.length ? `${(100 * sum / side.length).toFixed(1)}%` : '—';
  }
  const count = rows.filter(flagged).length;
  el('review-flag').textContent = `Mistakes & blunders (${count})${count ? ' ›' : ''}`;
  el('review-flag').disabled = !count;
  el('review-results').hidden = false;
  if (index === selected) renderMove();
  else el('review-next').disabled = selected + 1 >= rows.length;
}

run.onclick = async () => {
  if (controller) {
    cancel(); el('review-status').textContent = 'Review cancelled.'; return;
  }
  const pasted = el('import-box').open ? pgn.value.trim() : '';
  pageSource = !pasted;
  const id = ++sequence;
  const started = performance.now();
  controller = new AbortController();
  clearResults();
  run.textContent = 'Cancel review';
  mode.disabled = verify.disabled = pgn.disabled = true;
  el('review-status').textContent = 'Reading game…';
  try {
    const game = readGame(pasted || await requestGame(id));
    if (sequence !== id) return;
    const name = (text, fallback) => text && text !== '?' ? text : fallback;
    el('review-match').textContent = `${name(game.headers.White, 'White')} – ${name(game.headers.Black, 'Black')} · ${game.result}`;
    progress.max = game.moves.length; progress.value = 0; progress.hidden = false;
    el('review-status').textContent = 'Starting Stockfish…';
    const stockfish = engines.find(entry => entry.id === 'stockfish');
    await reviewGame(game, {
      worker: new Worker(stockfish.script), signal: controller.signal,
      budget: reviewBudgets[mode.value], verify: verify.checked,
      onMove(index, row) {
        updateRow(index, row);
        if (!row.verified) {
          progress.value = index + 1;
          el('review-status').textContent = `${index + 1} of ${game.moves.length} moves reviewed`;
        }
      },
      onVerify(n, total) { el('review-status').textContent = `Rechecking swing ${n} of ${total}…`; },
    });
    el('review-status').textContent = `${rows.length} moves reviewed in ${((performance.now() - started) / 1000).toFixed(1)} s`;
  } catch (error) {
    if (sequence === id) el('review-status').textContent = error.message;
  } finally {
    if (sequence === id) cancel();
  }
};

el('review-prev').onclick = () => selectMove(selected - 1);
el('review-next').onclick = () => selectMove(selected + 1);
choices.onchange = () => selectMove(Number(choices.value));
el('review-played').onclick = () => { showBest = false; renderMove(); };
el('review-best').onclick = () => { showBest = true; renderMove(); };
el('review-flag').onclick = () => {
  const next = rows.findIndex((row, i) => i > selected && flagged(row));
  selectMove(next < 0 ? rows.findIndex(flagged) : next);
};
el('import-box').ontoggle = pgn.oninput = sourceChanged;
sourceChanged();
