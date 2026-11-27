import { readGame, reviewBudgets, reviewGame, alternative } from './review.mjs';
import { whiteEvaluation, moveAtPoint, plotGame, markSelection } from './review-graph.mjs';

const el = id => document.getElementById(id);
const hostOrigin = location.ancestorOrigins[0];
const run = el('review-run'), graph = el('review-graph'), mode = el('review-mode');
const verify = el('review-verify'), choices = el('review-moves'), progress = el('review-progress');
let boardId, available = false, pending, controller, reviewedGameId, sequence = 0;
let rows = [], selected = 0, total = 0, showBest = false;
let replayPly = null, flipped = false;

function reportStatus(text) {
  el('review-status').textContent = text;
  el('review-announcement').textContent = text;
}

function setSettings(open) {
  el('review-settings').hidden = !open;
  el('settings-toggle').setAttribute('aria-expanded', String(open));
}
el('settings-toggle').onclick = () => setSettings(el('review-settings').hidden);

function sourceChanged() {
  el('review-source-note').textContent = available
    ? 'Stockfish charts the advantage and marks mistakes for both players.'
    : 'Open the Analysis board of a finished standard game to review it.';
  run.disabled = !available && !controller;
}

function cancel() {
  sequence++;
  pending?.reject(new DOMException('Review cancelled', 'AbortError'));
  controller?.abort();
  controller = null;
  run.textContent = rows.length ? 'Review again' : 'Review game';
  mode.disabled = verify.disabled = false;
  progress.hidden = true;
  el('review-results').removeAttribute('aria-busy');
  run.classList.add('primary');
  sourceChanged();
}

function resetMoves() {
  rows = []; selected = 0; showBest = false;
  choices.replaceChildren();
}

function clearResults() {
  resetMoves();
  total = 0;
  el('review-intro').hidden = false;
  run.textContent = 'Review game';
  el('review-results').hidden = true;
}

function requestGame(id) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Could not read the game. Refresh the Chess.com replay and try again.')), 5000);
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
    else pending.reject(Error('The game changed. Open the finished replay and try again.'));
  }
  if (data?.type !== 'position') return;
  if ((controller || rows.length) && (boardId !== data.gameId || !data.reviewAvailable)) {
    cancel(); clearResults();
    reportStatus('');
    replayPly = null;
  }
  if (available !== !!data.reviewAvailable || boardId !== data.gameId) {
    reviewedGameId = undefined;
    boardId = data.gameId; available = !!data.reviewAvailable; sourceChanged();
    if (available && !el('details').hidden && !el('review-view').hidden) startAvailableReview();
  }
  const orientationChanged = flipped !== Boolean(data.flipped);
  flipped = Boolean(data.flipped);
  if (replayPly !== data.reviewPly) {
    replayPly = data.reviewPly;
    if (rows[replayPly] && selected !== replayPly) {
      selected = replayPly; showBest = false; renderMove(); return;
    }
  }
  if (orientationChanged) renderMove();
});

function notation(move) {
  return `${move.before.split(' ')[5]}${move.color === 'w' ? '.' : '…'} ${move.san}`;
}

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
  board.classList.toggle('flipped', flipped);
  board.setAttribute('aria-label', `${label} ${move.san}, ${move.from} to ${move.to}. ${flipped ? 'Black' : 'White'} at the bottom.`);
}

function renderMove() {
  const row = rows[selected];
  if (!row) return;
  const best = alternative(row);
  choices.value = String(selected);
  el('review-prev').disabled = selected === 0;
  el('review-next').disabled = selected + 1 === rows.length;
  el('review-grade').textContent = row.grade;
  el('review-grade').dataset.grade = row.grade;
  const score = markSelection(graph, row, selected, total, notation(row.move));
  el('graph-score').textContent = score;
  el('review-eval').textContent = `${whiteEvaluation(row.before, row.move.color === 'w').text} → ${score}${row.verified ? ' · Rechecked' : ''}`;
  el('review-played').querySelector('b').textContent = row.move.san;
  el('review-best').querySelector('b').textContent = best ? best.san : '—';
  if (!best) showBest = false;
  el('review-best').disabled = !best;
  el('review-played').setAttribute('aria-pressed', String(!showBest));
  el('review-best').setAttribute('aria-pressed', String(showBest));
  drawBoard(showBest && best ? best : row.move, showBest ? 'Engine alternative' : 'Played');
}

function selectMove(index) {
  if (index < 0 || index >= rows.length) return;
  selected = index; showBest = false; renderMove();
  parent.postMessage({ type: 'review-jump', gameId: boardId, index, fen: rows[index].move.after }, hostOrigin);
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
  for (const [grade, button, count] of [['Blunder', 'review-flag', 'blunder-count'], ['Mistake', 'review-mistake', 'mistake-count']]) {
    const n = rows.filter(r => r.grade === grade).length;
    el(count).textContent = n;
    el(button).disabled = !n;
    el(button).setAttribute('aria-label', `Next ${grade.toLowerCase()} (${n} in game)`);
  }
  plotGame(graph, rows, total);
  el('review-intro').hidden = true;
  el('review-results').hidden = false;
  if (!row.verified && index === replayPly && selected !== index) {
    selected = index; showBest = false;
  }
  if (index === selected) renderMove();
  else el('review-next').disabled = selected + 1 >= rows.length;
}

run.onclick = async () => {
  if (controller) {
    cancel(); reportStatus('Review cancelled.'); return;
  }
  if (rows.length) el('review-results').setAttribute('aria-busy', 'true');
  reviewedGameId = boardId;
  const id = ++sequence;
  const started = performance.now();
  controller = new AbortController();
  run.textContent = 'Cancel review';
  run.classList.remove('primary');
  mode.disabled = verify.disabled = true;
  setSettings(false);
  reportStatus('Reading game…');
  try {
    const game = readGame(await requestGame(id));
    if (sequence !== id) return;
    const name = (text, fallback) => text && text !== '?' ? text : fallback;
    for (const color of ['White', 'Black']) {
      const player = el(`${color.toLowerCase()}-name`);
      player.textContent = name(game.headers[color], color);
      player.title = `${color} · ${player.textContent}`;
      player.parentElement.setAttribute('aria-label', player.title);
    }
    el('review-result').textContent = game.result.replace('1/2-1/2', '½–½').replace('1-0', '1–0').replace('0-1', '0–1');
    total = game.moves.length;
    el('graph-start').textContent = `Move ${game.moves[0].before.split(' ')[5]}`;
    el('graph-end').textContent = `Move ${game.moves.at(-1).before.split(' ')[5]}`;
    progress.max = game.moves.length; progress.value = 0; progress.hidden = false;
    reportStatus('Starting Stockfish…');
    const stockfish = engines.find(entry => entry.id === 'stockfish');
    await reviewGame(game, {
      worker: new Worker(stockfish.script), signal: controller.signal,
      budget: reviewBudgets[mode.value], verify: verify.checked,
      onMove(index, row) {
        if (index === 0 && !row.verified) {
          resetMoves();
          el('review-results').removeAttribute('aria-busy');
        }
        updateRow(index, row);
        if (!row.verified) {
          progress.value = index + 1;
          el('review-status').textContent = `${index + 1} of ${game.moves.length} moves reviewed`;
        }
      },
      onVerify(n, total) { el('review-status').textContent = `Rechecking swing ${n} of ${total}…`; },
    });
    reportStatus(`${rows.length} moves reviewed in ${((performance.now() - started) / 1000).toFixed(1)} s`);
  } catch (error) {
    if (sequence === id) reportStatus(error.message);
  } finally {
    if (sequence === id) cancel();
  }
};

function startAvailableReview() {
  if (available && !controller && reviewedGameId !== boardId) run.click();
}
el('review-tab').addEventListener('click', startAvailableReview);
el('toggle').addEventListener('click', () => {
  if (!el('details').hidden && !el('review-view').hidden) startAvailableReview();
});

el('review-prev').onclick = () => selectMove(selected - 1);
el('review-next').onclick = () => selectMove(selected + 1);
choices.onchange = () => selectMove(Number(choices.value));
el('review-played').onclick = () => { showBest = false; renderMove(); };
el('review-best').onclick = () => { showBest = true; renderMove(); };
function jumpToGrade(grade) {
  const next = rows.findIndex((row, i) => i > selected && row.grade === grade);
  selectMove(next < 0 ? rows.findIndex(row => row.grade === grade) : next);
}
el('review-flag').onclick = () => jumpToGrade('Blunder');
el('review-mistake').onclick = () => jumpToGrade('Mistake');
graph.addEventListener('click', event => {
  const marker = event.target.closest('[data-index]');
  const bounds = graph.getBoundingClientRect();
  const index = marker ? Number(marker.dataset.index) : moveAtPoint((event.clientX - bounds.left) / bounds.width, total, rows.length);
  selectMove(index);
});
graph.addEventListener('keydown', event => {
  const target = { ArrowRight: selected + 1, ArrowUp: selected + 1, ArrowLeft: selected - 1,
    ArrowDown: selected - 1, Home: 0, End: rows.length - 1 }[event.key];
  if (target === undefined) return;
  event.preventDefault(); selectMove(target);
});
sourceChanged();
