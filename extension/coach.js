'use strict';
const site = location.ancestorOrigins[0];
const byId = id => document.getElementById(id);
const hint = byId('hint'), reveal = byId('reveal'), auto = byId('auto');
const moveDelay = byId('move-delay');
const maxMoveDelaySeconds = 7;
byId('delay-range').textContent = `1–${maxMoveDelaySeconds} s`;
const toggle = byId('toggle'), details = byId('details');
const pieces = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };
const movePattern = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const engineSelect = byId('engine'), picture = byId('piece');
const engineKey = 'board-coach.engine';
for (const engine of engines) engineSelect.add(new Option(engine.name, engine.id));
let engine = engines[0];
try {
  const saved = localStorage.getItem(engineKey);
  engine = engines.find(entry => entry.id === saved) || engine;
} catch { /* The chooser also works if browser storage is disabled. */ }
engineSelect.value = engine.id;
let worker, preferredCollapsed, boardBounds;
let ready = false, engineFailed = false, level = 'hidden';
let current, searching, best, lastGameId, attempted = false, pendingMove, checkPlay, autoplayError = false;
let moveTimer = null;
let moveDeadline = 0;
let playerDelaySeconds = 1;

function pieceAt(fen, square) {
  const rank = fen.split(' ')[0].split('/')[8 - Number(square[1])];
  const files = rank.replace(/[1-8]/g, n => '.'.repeat(Number(n)));
  const symbol = files[square.charCodeAt(0) - 97];
  return symbol !== '.' ? symbol : undefined;
}

function setText(id, text) {
  const element = byId(id);
  if (element.textContent !== text) element.textContent = text;
}

function opponentSide(position) {
  const side = position.ratings.playerSide ?? position.fen.split(' ')[1];
  return side === 'w' ? 'b' : 'w';
}

function targetElo(position) {
  const rating = position.ratings[opponentSide(position)] ?? engine.elo.fallback;
  return Math.max(engine.elo.min, Math.min(engine.elo.max, rating));
}

function renderRatings() {
  byId('adaptive-ratings').hidden = !engine.elo || !current?.fen;
  if (byId('adaptive-ratings').hidden) return;
  const ratings = current.ratings;
  if (!ratings) {
    setText('rating-pair', 'Reading game ratings…');
    setText('engine-target', '');
    return;
  }
  const opponent = opponentSide(current);
  const unknown = '—';
  setText('rating-pair', ratings.playerSide
    ? `You ${ratings[ratings.playerSide] ?? unknown} · Opponent ${ratings[opponent] ?? unknown}`
    : `White ${ratings.w ?? unknown} · Black ${ratings.b ?? unknown}`);
  const target = targetElo(current);
  const reason = !ratings[opponent] ? ' · default' : target !== ratings[opponent] ? ' · engine limit' : '';
  setText('engine-target', `Engine target ${target}${reason}`);
}

function renderMoveCountdown() {
  const waiting = moveTimer !== null;
  byId('delay-range').hidden = waiting;
  byId('move-countdown').hidden = !waiting;
  if (waiting) {
    const remainingMs = Math.max(0, moveDeadline - performance.now());
    const seconds = Math.ceil(remainingMs / 100) / 10;
    setText('move-countdown', `${seconds.toFixed(1)} s left`);
  }
}

function render() {
  const active = current?.fen && !current.ended && !engineFailed;
  const usable = Boolean(active && !best?.terminal);
  const showResult = active && level !== 'hidden' && best?.move;
  const symbol = showResult ? pieceAt(current.fen, best.move.slice(0, 2)) : undefined;
  const piece = pieces[symbol?.toLowerCase()] || 'Piece';
  picture.hidden = !symbol;
  const tile = byId('piece-tile');
  tile.hidden = !symbol;
  if (symbol) {
    const white = symbol === symbol.toUpperCase();
    const src = `pieces/${white ? 'w' : 'b'}${symbol.toUpperCase()}.png`;
    if (picture.getAttribute('src') !== src) picture.src = src;
    picture.alt = `${white ? 'White' : 'Black'} ${piece.toLowerCase()}`;
    const square = best.move.slice(0, 2);
    setText('piece-square', square);
    tile.classList.toggle('dark', (square.charCodeAt(0) - 97 + Number(square[1])) % 2 === 1);
  }
  const running = searching && searching.position === current;
  setText('elapsed', best ? `${Math.round(best.elapsedMs)} ms` : running ? 'Running…' : '—');
  renderRatings();
  hint.disabled = reveal.disabled = !usable;
  hint.setAttribute('aria-pressed', String(level === 'hint' && usable));
  reveal.setAttribute('aria-pressed', String(level === 'move' && usable));
  hint.textContent = level === 'hint' && usable ? 'Hide hint' : 'Piece hint';
  reveal.textContent = level === 'move' && usable ? 'Hide move' : 'Show move';
  hint.classList.toggle('primary', level !== 'hint');
  reveal.classList.toggle('primary', level === 'hint');
  auto.disabled = !pendingMove && (!usable || !current?.autoAvailable || autoplayError);
  byId('move-delay-label').hidden = !current?.autoAvailable;
  setText('move-delay-name', current?.bot ? 'Practice delay' : 'Delay moves');
  renderMoveCountdown();
  const clockMismatch = current?.clockSide && current.clockSide !== current.fen?.split(' ')[1];
  let autoStatus = 'Off';
  if (!current?.fen) autoStatus = 'Waiting for a game';
  else if (current.ended || best?.terminal) autoStatus = 'Game over';
  else if (engineFailed) autoStatus = 'Engine unavailable';
  else if (autoplayError) autoStatus = 'Paused';
  else if (pendingMove) autoStatus = 'Confirming move';
  else if (moveTimer !== null) autoStatus = current.bot ? 'Practice delay' : `Move delay · ${playerDelaySeconds} s`;
  else if (!current.autoAvailable) autoStatus = 'No active player board';
  else if (auto.checked) autoStatus = clockMismatch ? 'Check the clock' : current.canPlay ? 'Your turn' : 'Waiting for your turn';
  setText('auto-status', autoStatus);
  byId('disc').hidden = !current?.fen;
  let title = 'Waiting for a position', text = 'Open an interactive board on Chess.com.';
  let turn = 'Waiting for board';
  if (current?.fen) {
    const [, side, , , , number] = current.fen.split(' ');
    turn = `${side === 'w' ? 'White' : 'Black'} to move${number ? ` · Move ${number}` : ''}`;
    byId('disc').classList.toggle('black', side === 'b');
  }
  if (engineFailed) {
    title = 'Engine unavailable'; text = 'Choose another engine or reload the extension.';
  } else if (current?.ended || best?.terminal) {
    turn = 'Game over'; title = 'Position complete'; text = 'Step back a move to explore another position.';
  } else if (active && level === 'hidden' && auto.checked) {
    title = current.canPlay ? 'Choosing your move' : 'Waiting for your turn';
    text = current.canPlay ? `${engine.name} is playing this turn.` : 'Auto-play resumes after the reply.';
  } else if (active && level === 'hidden') {
    title = 'Find the next move'; text = 'Start with a piece hint, or reveal the move.';
  } else if (active && !best) {
    title = 'Thinking…'; text = 'Searching this position.';
  } else if (active && best) {
    const from = best.move.slice(0, 2), to = best.move.slice(2, 4);
    if (level === 'hint') {
      title = `${piece} on ${from}`; text = 'Where would you move it?';
    } else {
      const castle = piece === 'King' && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2;
      const capture = pieceAt(current.fen, to) || (piece === 'Pawn' && from[0] !== to[0]);
      title = castle ? `Castle ${to[0] === 'g' ? 'kingside' : 'queenside'}` : `${piece} ${capture ? 'takes' : 'to'} ${to}`;
      if (best.move[4]) title += ` = ${best.move[4].toUpperCase()}`;
      text = `${from} → ${to}`;
      if (best.reply) text += ` · Expected reply ${best.reply.slice(0, 2)} → ${best.reply.slice(2, 4)}${best.reply[4] ? '=' + best.reply[4].toUpperCase() : ''}`;
    }
  }
  if (pendingMove) {
    title = 'Confirming your move'; text = 'Waiting for the board and the running clock to update.';
  } else if (autoplayError) {
    title = 'Move unconfirmed'; text = 'Check the move list. If your clock is running, play your move on the board.';
  } else if (auto.checked && clockMismatch) {
    title = 'Check the running clock'; text = 'The board and the clock show different turns. Check the latest move.';
  } else if (moveTimer !== null && level === 'hidden') {
    title = 'Your move is ready'; text = 'Turn off Auto-play during the delay to take over.';
  }
  setText('turn', turn); setText('move', title); setText('context', text);
}

function markBoard() {
  if (!current?.fen) return;
  const squares = [];
  if (!details.hidden && !byId('position-view').hidden && best?.move && level !== 'hidden') {
    squares.push(best.move.slice(0, 2));
    if (level === 'move') squares.push(best.move.slice(2, 4));
  }
  parent.postMessage({ ...current, type: 'coach-mark', squares }, site);
}

function search() {
  if (engineFailed || !current?.fen || current.ended || searching || best) return;
  if (engine.elo && !current.ratings) return;
  if (!current.bot && level === 'hidden' && !(auto.checked && current.canPlay)) return;
  if (!worker) {
    try { worker = new Worker(engine.script); } catch { return failEngine(); }
    worker.onmessage = event => { if (event.currentTarget === worker) onEngineMessage(event.data); };
    worker.onerror = event => { if (event.currentTarget === worker) failEngine(); };
    worker.postMessage('uci');
  }
  if (!ready) return;
  searching = { position: current, started: performance.now() };
  if (engine.elo) {
    worker.postMessage('setoption name UCI_LimitStrength value true');
    worker.postMessage(`setoption name UCI_Elo value ${targetElo(current)}`);
  }
  worker.postMessage(current.position);
  worker.postMessage(engine.search);
  render();
}

function resetEngine() {
  cancelMoveDelay();
  worker?.terminate();
  worker = undefined;
  ready = false; searching = null; best = null;
}

function failEngine() {
  clearPendingMove();
  resetEngine();
  engineFailed = true; auto.checked = false;
  render(); markBoard();
}

engineSelect.onchange = () => {
  engine = engines.find(entry => entry.id === engineSelect.value);
  if (engine.elo && current) current.ratings = undefined;
  try { localStorage.setItem(engineKey, engine.id); } catch { /* Session-only selection. */ }
  resetEngine();
  engineFailed = false;
  render(); markBoard(); search();
};

function clearPendingMove() {
  clearTimeout(checkPlay); pendingMove = null;
}

function pauseAutoplay() {
  clearPendingMove(); auto.checked = false; autoplayError = true; render();
}

function cancelMoveDelay() {
  clearTimeout(moveTimer);
  moveTimer = null;
}

function submitMove() {
  attempted = true; pendingMove = current;
  parent.postMessage({ ...current, type: 'play-move', move: best.move }, site);
  checkPlay = setTimeout(pauseAutoplay, 2000);
  render();
}

function playIfEnabled() {
  if (!auto.checked || !current?.canPlay || !best?.move || attempted || pendingMove || moveTimer !== null) return;
  if (moveDelay.checked) {
    const position = current;
    const delayMs = current.bot
      ? 1000 + Math.floor(Math.random() * ((maxMoveDelaySeconds - 1) * 1000 + 1))
      : playerDelaySeconds * 1000;
    moveDeadline = performance.now() + delayMs;
    moveTimer = setTimeout(() => {
      moveTimer = null;
      if (current === position && current.canPlay && auto.checked && best?.move) {
        if (!current.bot) playerDelaySeconds = playerDelaySeconds % maxMoveDelaySeconds + 1;
        submitMove();
      } else render();
    }, delayMs);
    render();
    return;
  }
  submitMove();
}

function moveConfirmed(before, after) {
  if (!after.fen || before.fen === after.fen) return false;
  if (before.bot) return true;
  const [, beforeSide, , , , beforeNumber] = before.fen.split(' ');
  const [, afterSide, , , , afterNumber] = after.fen.split(' ');
  if (after.clockSide !== afterSide) return false;
  // An immediate reply can put the clock back on our side between board polls.
  return beforeSide !== afterSide || Number(afterNumber) > Number(beforeNumber);
}

auto.onchange = () => {
  if (!auto.checked) {
    cancelMoveDelay();
    clearPendingMove();
  }
  autoplayError = false;
  search(); playIfEnabled(); render();
};
moveDelay.onchange = () => {
  cancelMoveDelay();
  playIfEnabled();
  render();
};
function setLevel(next) {
  level = level === next ? 'hidden' : next;
  render(); markBoard(); search();
}
hint.onclick = () => setLevel('hint');
reveal.onclick = () => setLevel('move');

window.addEventListener('message', ({ source, origin, data }) => {
  if (source !== parent || origin !== site) return;
  if (data?.type === 'play-failed' && pendingMove && data.fen === pendingMove.fen && data.gameId === pendingMove.gameId) {
    pauseAutoplay();
    return;
  }
  if (data?.type !== 'position') return;
  const hadPendingMove = Boolean(pendingMove);
  if (pendingMove && (pendingMove.gameId !== data.gameId || data.ended || moveConfirmed(pendingMove, data))) clearPendingMove();
  const bounds = data.bounds;
  if (bounds?.left !== boardBounds?.left || bounds?.right !== boardBounds?.right || bounds?.bottom !== boardBounds?.bottom) {
    boardBounds = bounds;
    resize();
  }
  if (current && current.gameId === data.gameId && current.fen === data.fen &&
      current.position === data.position && current.ended === data.ended && current.bot === data.bot &&
      current.autoAvailable === data.autoAvailable) {
    const ratings = data.ratings;
    const ratingsChanged = engine.elo && ratings && (ratings.w !== current.ratings?.w ||
      ratings.b !== current.ratings?.b || ratings.playerSide !== current.ratings?.playerSide);
    if (ratingsChanged) {
      const oldTarget = current.ratings && targetElo(current);
      current.ratings = ratings;
      if (oldTarget !== targetElo(current)) resetEngine();
    }
    if (ratingsChanged || current.canPlay !== data.canPlay || current.clockSide !== data.clockSide || (hadPendingMove && !pendingMove)) {
      current.canPlay = data.canPlay;
      current.clockSide = data.clockSide;
      if (!data.canPlay) cancelMoveDelay();
      render(); search();
    }
    return playIfEnabled();
  }
  cancelMoveDelay();
  if (preferredCollapsed === undefined && Boolean(current?.fen) !== Boolean(data.fen)) setCollapsed(!data.fen);
  if (lastGameId !== data.gameId || current?.bot !== data.bot || !data.autoAvailable) moveDelay.checked = false;
  if (lastGameId !== data.gameId) {
    level = data.bot ? 'move' : 'hidden';
    playerDelaySeconds = 1;
  }
  if (lastGameId !== data.gameId || (!data.autoAvailable && !pendingMove)) auto.checked = false;
  lastGameId = data.gameId;
  attempted = false; autoplayError = false;
  if (searching && !searching.stopped) { searching.stopped = true; worker.postMessage('stop'); }
  best = null; current = data;
  render(); search();
});

function onEngineMessage(message) {
  if (typeof message !== 'string') return;
  const data = message.trim();
  if (data === 'uciok') return worker.postMessage('isready');
  if (data === 'readyok') { ready = true; return search(); }
  if (!data.startsWith('bestmove ')) return;
  const evaluated = searching; searching = null;
  if (!evaluated || evaluated.position !== current || evaluated.stopped) return search();
  const elapsedMs = performance.now() - evaluated.started;
  const [, move, ponder, reply] = data.trim().split(/\s+/);
  best = movePattern.test(move) ? { move, reply: ponder === 'ponder' && movePattern.test(reply) ? reply : null, elapsedMs } : { terminal: true, elapsedMs };
  if (best.terminal) auto.checked = false;
  render(); markBoard(); playIfEnabled();
}

const tabs = [byId('position-tab'), byId('review-tab')];
const tablist = document.querySelector('[role=tablist]');
const scrollport = byId('view-scroll');

function resize() {
  if (!site) return;
  const panel = byId('panel');
  const borders = panel.offsetHeight - panel.clientHeight;
  const pixels = el => el.getBoundingClientRect().height;
  const height = Math.ceil(pixels(panel.querySelector('header')) + pixels(tablist) + pixels(byId('panel-content')) + borders);
  parent.postMessage({ type: 'coach-size', height, bounds: boardBounds, collapsed: details.hidden, reviewing: !byId('review-view').hidden }, site);
}
function setSection(reviewing) {
  byId('position-view').hidden = reviewing;
  byId('review-view').hidden = !reviewing;
  for (const [index, tab] of tabs.entries()) {
    const selected = index === Number(reviewing);
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
  scrollport.scrollTop = 0;
  markBoard(); resize();
}
byId('position-tab').onclick = () => setSection(false);
byId('review-tab').onclick = () => setSection(true);
tablist.onkeydown = event => {
  if (!tabs.includes(event.target)) return;
  let next;
  if (event.key === 'Home') next = tabs[0];
  else if (event.key === 'End') next = tabs.at(-1);
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') next = tabs[1 - tabs.indexOf(event.target)];
  else return;
  event.preventDefault();
  for (const tab of tabs) tab.tabIndex = tab === next ? 0 : -1;
  next.focus();
};
tablist.onfocusout = event => {
  if (tablist.contains(event.relatedTarget)) return;
  for (const tab of tabs) tab.tabIndex = tab.getAttribute('aria-selected') === 'true' ? 0 : -1;
};
function setCollapsed(collapsed) {
  details.hidden = collapsed;
  toggle.setAttribute('aria-label', details.hidden ? 'Expand Chess Coach' : 'Collapse Chess Coach');
  toggle.title = toggle.getAttribute('aria-label');
  toggle.setAttribute('aria-expanded', String(!details.hidden));
  resize();
}
toggle.onclick = () => {
  preferredCollapsed = !details.hidden;
  setCollapsed(preferredCollapsed);
  markBoard();
};
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || details.hidden || event.target.matches('select') || event.defaultPrevented) return;
  toggle.click();
  toggle.focus();
});
new ResizeObserver(resize).observe(byId('panel-content'));
function readBoard() {
  if (moveTimer !== null) renderMoveCountdown();
  parent.postMessage({ type: 'read-board', includeRatings: Boolean(engine.elo) }, site);
  setTimeout(readBoard, current?.fen ? 180 : 800);
}
if (/^https:\/\/(?:[a-z0-9-]+\.)*chess\.com$/i.test(site)) readBoard();
