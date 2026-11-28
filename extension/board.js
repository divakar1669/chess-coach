(() => {
  const botRoute = () => /^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?play\/computer(?:\/|$)/i.test(location.pathname);
  const liveRoute = () => /^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?(?:game\/(?:live\/)?\d+|play(?:\/online)?|live)\/?$/i.test(location.pathname);
  const boardSelector = 'wc-chess-board, chess-board';
  const coordinate = /^[a-h][1-8]$/;
  let previousBoard, previousGame, previousMatchId, previousPath, lastFen, lastNode, position;
  let gameId = 0;
  let cachedRatings, nextRatingRead = 0;
  let markers = [];
  let selectedBoard;
  const observedDocuments = new WeakSet();

  function findBoard() {
    let choice = {}, bestScore = -1;
    function visit(doc, viewport, offsetX = 0, offsetY = 0) {
      if (!observedDocuments.has(doc)) {
        observedDocuments.add(doc);
        doc.addEventListener('pointerdown', event => {
          const board = event.target.closest?.(boardSelector);
          if (board) selectedBoard = board;
        }, { capture: true, passive: true });
      }
      for (const el of doc.querySelectorAll(`${boardSelector}, iframe`)) {
        if (el.id === 'bot-board-coach') continue;
        const child = el.tagName === 'IFRAME' ? el.contentDocument : null;
        if (!child && typeof el.game?.getFEN !== 'function') continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || doc.defaultView.getComputedStyle(el).visibility !== 'visible') continue;
        const left = Math.max(viewport.left, r.left), right = Math.min(viewport.right, r.right);
        const top = Math.max(viewport.top, r.top), bottom = Math.min(viewport.bottom, r.bottom);
        if (child) {
          visit(child, { left: left - r.left, right: right - r.left, top: top - r.top, bottom: bottom - r.top }, offsetX + r.left, offsetY + r.top);
          continue;
        }
        const area = Math.max(0, right - left) * Math.max(0, bottom - top);
        const score = area > 0 && el === selectedBoard ? Infinity : area;
        if (score <= bestScore) continue;
        // Some boards render before their game has initialized.
        let fen;
        try { fen = el.game.getFEN(); } catch { continue; }
        if (typeof fen !== 'string' || !fen) continue;
        const placement = fen.split(' ', 1)[0];
        if (!placement.includes('K') || !placement.includes('k')) continue;
        bestScore = score;
        const bounds = area ? { left: Math.floor(offsetX + left), right: Math.ceil(offsetX + right), bottom: Math.ceil(offsetY + bottom) } : null;
        choice = { board: el, fen, bounds };
      }
    }
    visit(document, { left: 0, top: 0, right: innerWidth, bottom: innerHeight });
    return choice;
  }

  function clearMarks() {
    markers.forEach(marker => marker.remove());
    markers = [];
  }

  function mark(board, squares) {
    clearMarks();
    squares.forEach((square, index) => {
      const marker = document.createElement('span');
      // The board positions its square classes and reverses them when flipped.
      marker.className = `square-${square.charCodeAt(0) - 96}${square[1]}`;
      marker.dataset.coachSquare = square;
      marker.setAttribute('aria-hidden', 'true');
      marker.style.cssText = 'position:absolute;top:0;left:0;width:12.5%;height:12.5%;box-sizing:border-box;pointer-events:none;z-index:9;';
      const ring = document.createElement('span');
      ring.style.cssText = index === 0
        ? 'position:absolute;inset:4%;border:3px solid #f3ffcf;box-shadow:0 0 0 2px #305730,inset 0 0 0 1px #305730;border-radius:12%;'
        : 'position:absolute;inset:22%;border:5px solid #305730;box-shadow:0 0 0 2px #f3ffcf,inset 0 0 0 2px #f3ffcf;border-radius:50%;';
      marker.append(ring);
      board.append(marker);
      markers.push(marker);
    });
  }

  function enginePosition(game, fen) {
    const line = game.getCurrentFullLine?.();
    if (!line?.length || !line[0].beforeFen || line.at(-1).fen !== fen) return `position fen ${fen}`;
    const moves = [];
    for (const node of line) {
      if (!coordinate.test(node.from) || !coordinate.test(node.to)) return `position fen ${fen}`;
      const promotion = node.san?.match(/=([QRBN])/)?.[1].toLowerCase() || '';
      let to = node.to;
      if (/^O-O/.test(node.san)) to = (node.san.startsWith('O-O-O') ? 'c' : 'g') + node.from[1];
      moves.push(node.from + to + promotion);
    }
    return `position fen ${line[0].beforeFen} moves ${moves.join(' ')}`;
  }

  function hasFinishedGame(game) {
    if (typeof game?.getPGN !== 'function') return false;
    try {
      return ['1-0', '0-1', '1/2-1/2'].includes(game.getResult?.()) &&
        /^(chess|standard)$/i.test(game.getVariant?.() ?? 'chess');
    } catch { return false; } // Some Chess.com boards initialize their result after the position.
  }

  function parseRating(value) {
    const digits = String(value ?? '').trim().match(/^\(?(\d{1,4})\??\)?$/)?.[1];
    return Number(digits) || null;
  }

  function readRatings(board) {
    let headers;
    try {
      headers = board.game.getHeaders?.();
      if (!headers && typeof board.game.getPGN === 'function') {
        const tags = String(board.game.getPGN()).matchAll(/^\[(WhiteElo|BlackElo)\s+"(\d+)"\]/gm);
        headers = Object.fromEntries(Array.from(tags, ([, name, value]) => [name, value]));
      }
    } catch { /* Player cards can load before the game's headers. */ }
    const ratings = { w: parseRating(headers?.WhiteElo), b: parseRating(headers?.BlackElo) };
    const layout = board.closest('#board-layout-main');
    if (layout && (!ratings.w || !ratings.b) && layout.querySelector(boardSelector) === board) {
      const bottom = board.classList.contains('flipped') ? 'b' : 'w';
      for (const [side, row] of [[bottom, 'bottom'], [bottom === 'w' ? 'b' : 'w', 'top']]) {
        const card = layout.querySelector(`#board-layout-player-${row}`);
        const score = card?.querySelector('.rating-score-rating, [class*="cc-user-rating-"], .user-tagline-rating');
        ratings[side] ??= parseRating(score?.textContent);
      }
    }
    return ratings;
  }

  function runningClockSide() {
    const clocks = Array.from(document.querySelectorAll('.clock-component.clock-player-turn'))
      .filter(clock => clock.getClientRects().length);
    if (clocks.length !== 1) return null;
    if (clocks[0].classList.contains('clock-white')) return 'w';
    if (clocks[0].classList.contains('clock-black')) return 'b';
    return null;
  }

  function playOnLiveBoard(board, from, to, promotion, side) {
    const rect = board.getBoundingClientRect();
    const flipped = board.classList.contains('flipped');
    function point(square) {
      const file = square.charCodeAt(0) - 97, rank = Number(square[1]) - 1;
      return {
        clientX: rect.left + ((flipped ? 7 - file : file) + 0.5) * rect.width / 8,
        clientY: rect.top + ((flipped ? rank : 7 - rank) + 0.5) * rect.height / 8,
      };
    }
    function targetAt({ clientX, clientY }, promotionOption) {
      const target = document.elementsFromPoint(clientX, clientY).find(el => el.id !== 'bot-board-coach');
      if (!target || !board.contains(target)) throw Error('Square unavailable');
      if (promotionOption ? !promotionOption.contains(target) :
          target.closest('button, a, input, select, [role="button"], [role="dialog"], dialog, .promotion-window')) {
        throw Error('Board control covers square');
      }
      return target;
    }
    function tap(target, coords) {
      const init = { ...coords, bubbles: true, composed: true, cancelable: true, button: 0,
        pointerType: 'mouse', pointerId: 1, isPrimary: true, altKey: Boolean(promotion) };
      target.dispatchEvent(new PointerEvent('pointerdown', { ...init, buttons: 1 }));
      target.dispatchEvent(new PointerEvent('pointerup', { ...init, buttons: 0 }));
    }
    const start = point(from), end = point(to);
    targetAt(end); // Leave the current selection alone if the destination is behind a dialog.
    tap(targetAt(start), start);
    tap(targetAt(end), end);
    if (promotion) {
      const option = board.querySelector(`.promotion-window--visible .promotion-piece.${side}${promotion}`);
      if (option) {
        const r = option.getBoundingClientRect();
        const center = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
        tap(targetAt(center, option), center);
      }
    }
  }

  window.addEventListener('message', async event => {
    const frame = document.getElementById('bot-board-coach');
    if (!frame || event.source !== frame.contentWindow || !event.origin.startsWith('chrome-extension://') ||
        event.origin !== new URL(frame.src).origin) return;
    const request = event.data;
    if (!['read-board', 'read-review', 'review-jump', 'coach-mark', 'play-move'].includes(request?.type)) return;
    const reply = data => event.source.postMessage(data, event.origin);
    try {
      const { board, fen, bounds } = findBoard();
      const game = board?.game;
      const matchId = game?.getGameId?.();
      const node = game?.getSelectedNode?.()?.ids;
      const nodeKey = node ? `${node.line}/${node.move}` : '';
      const changedGame = board !== previousBoard || game !== previousGame || matchId !== previousMatchId || location.pathname !== previousPath;
      if (changedGame) {
        nextRatingRead = 0;
        previousBoard = board;
        previousGame = game;
        previousMatchId = matchId;
        previousPath = location.pathname;
        gameId++;
      }
      if (changedGame || lastFen !== fen || nodeKey !== lastNode) {
        clearMarks();
        lastFen = fen;
        lastNode = nodeKey;
        position = fen ? enginePosition(game, fen) : '';
      }
      const mainBoard = board?.ownerDocument === document;
      const bot = mainBoard && botRoute();
      const playingPage = bot || (mainBoard && liveRoute());
      const reviewAvailable = hasFinishedGame(game);
      if (request.type === 'read-review') {
        const pgn = reviewAvailable && request.gameId === gameId ? game.getPGN() : null;
        return reply({ type: 'review-source', requestId: request.requestId, gameId, pgn });
      }
      if (request.type === 'review-jump') {
        if (!reviewAvailable || request.gameId !== gameId || !Number.isSafeInteger(request.index) || request.index < 0) return;
        const target = game.getLine?.(0)?.[request.index];
        // Chess.com may record an en-passant target even when no pawn can capture there.
        const positionKey = fen => fen?.split(' ').slice(0, 3).join(' ');
        if (target?.ids?.line === 0 && target.fen && positionKey(target.fen) === positionKey(request.fen)) {
          game.selectNode?.(target.ids.line, target.ids.move);
        }
        return;
      }
      const atLatest = playingPage && game.isAtEndOfLine?.() === true;
      const finished = playingPage && (reviewAvailable || game.isGameOver?.() === true);
      const ended = finished && atLatest;
      const playerSide = playingPage ? game.getPlayingAs?.() : null;
      const autoAvailable = !!bounds && atLatest && !finished && playerSide != null &&
        (node?.line == null || node.line === 0) && /^(chess|standard)$/i.test(game.getVariant?.() ?? 'chess') &&
        !game.pregame?.get?.() && typeof game.getTurn === 'function' &&
        (!bot || typeof game.move === 'function') && typeof game.getLegalMoves === 'function' &&
        typeof game.getMode?.()?.isAllowedToMove === 'function';
      const clockSide = playingPage && !bot ? runningClockSide() : null;
      const turn = fen?.split(' ')[1];
      const canPlay = autoAvailable && (!clockSide || clockSide === turn) && playerSide === game.getTurn() && game.getMode().isAllowedToMove() === true;
      if (request.type === 'read-board') {
        const reviewPly = reviewAvailable && node?.line === 0 && Number.isSafeInteger(node.move) && node.move >= 0 ? node.move : null;
        const flipped = board?.classList.contains('flipped') === true;
        let ratings;
        if (board && request.includeRatings) {
          if (performance.now() >= nextRatingRead) {
            cachedRatings = readRatings(board);
            nextRatingRead = performance.now() + 1000;
          }
          ratings = { ...cachedRatings, playerSide: ['w', 'b'].includes(playerSide) ? playerSide : null };
        }
        return reply({ type: 'position', fen, position, gameId, ended, autoAvailable, canPlay, clockSide, bot, reviewAvailable, reviewPly, flipped, bounds, ratings });
      }
      if (!fen || gameId !== request.gameId || fen !== request.fen || position !== request.position) return;
      if (request.type === 'coach-mark') {
        if (Array.isArray(request.squares) && request.squares.length <= 2 && request.squares.every(sq => coordinate.test(sq))) {
          mark(board, request.squares);
        }
        return;
      }
      if (!canPlay || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(request.move)) return;
      const from = request.move.slice(0, 2), to = request.move.slice(2, 4);
      let move = game.getLegalMoves().find(candidate => {
        if (candidate.from !== from) return false;
        if (candidate.to === to) return true;
        if (!/^O-O/.test(candidate.san)) return false;
        return to === (candidate.san.startsWith('O-O-O') ? 'c' : 'g') + from[1];
      });
      if (!move) throw Error('Move unavailable');
      // The live board model can advance locally without submitting the move to the match.
      if (!bot) return playOnLiveBoard(board, from, to, request.move[4], turn);
      if (request.move[4]) {
        const capture = from[0] === to[0] ? '' : from[0] + 'x';
        move = { san: `${capture}${to}=${request.move[4].toUpperCase()}` };
      }
      if (await game.move({ ...move, animate: true, userGenerated: true }) === false) throw Error('Move declined');
    } catch {
      if (request.type === 'read-review') reply({ type: 'review-source', requestId: request.requestId, gameId, pgn: null });
      if (request.type === 'play-move') reply({ type: 'play-failed', gameId: request.gameId, fen: request.fen });
      if (request.type === 'read-board') reply({ type: 'position', gameId });
    }
  });
  new MutationObserver(() => {
    if (markers.length && !document.getElementById('bot-board-coach')) clearMarks();
  }).observe(document.body, { childList: true });
})();
