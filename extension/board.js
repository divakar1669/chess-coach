(() => {
  const botRoute = () => /^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?play\/computer(?:\/|$)/i.test(location.pathname);
  const boardSelector = 'wc-chess-board, chess-board';
  const coordinate = /^[a-h][1-8]$/;
  let previousBoard, previousGame, previousPath, lastFen, lastNode, position;
  let gameId = 0;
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

  window.addEventListener('message', event => {
    const frame = document.getElementById('bot-board-coach');
    if (!frame || event.source !== frame.contentWindow || !event.origin.startsWith('chrome-extension://') ||
        event.origin !== new URL(frame.src).origin) return;
    const request = event.data;
    if (!['read-board', 'read-review', 'review-jump', 'coach-mark', 'play-move'].includes(request?.type)) return;
    const reply = data => event.source.postMessage(data, event.origin);
    try {
      const { board, fen, bounds } = findBoard();
      const game = board?.game;
      const node = game?.getSelectedNode?.()?.ids;
      const nodeKey = node ? `${node.line}/${node.move}` : '';
      const changedGame = board !== previousBoard || game !== previousGame || location.pathname !== previousPath;
      if (changedGame) {
        previousBoard = board;
        previousGame = game;
        previousPath = location.pathname;
        gameId++;
      }
      if (changedGame || lastFen !== fen || nodeKey !== lastNode) {
        clearMarks();
        lastFen = fen;
        lastNode = nodeKey;
        position = fen ? enginePosition(game, fen) : '';
      }
      const bot = board?.ownerDocument === document && botRoute();
      const ended = bot && game?.isGameOver?.() === true && game?.isAtEndOfLine?.() === true;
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
      const canPlay = !!fen && bot && !ended && !game.pregame?.get?.() &&
        game.getPlayingAs?.() != null && game.getPlayingAs() === game.getTurn() &&
        game.isAtEndOfLine?.() === true && game.getMode?.().isAllowedToMove?.() === true;
      if (request.type === 'read-board') {
        const reviewPly = reviewAvailable && node?.line === 0 && Number.isSafeInteger(node.move) && node.move >= 0 ? node.move : null;
        const flipped = board?.classList.contains('flipped') === true;
        return reply({ type: 'position', fen, position, gameId, ended, canPlay, bot, reviewAvailable, reviewPly, flipped, bounds });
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
      let move = game.getLegalMoves().find(candidate => candidate.from === from && candidate.to === to);
      if (!move) throw Error('Move unavailable');
      if (request.move[4]) {
        const capture = from[0] === to[0] ? '' : from[0] + 'x';
        move = { san: `${capture}${to}=${request.move[4].toUpperCase()}` };
      }
      game.move({ ...move, animate: true, userGenerated: true });
    } catch {
      if (request.type === 'read-review') reply({ type: 'review-source', requestId: request.requestId, gameId, pgn: null });
      if (request.type === 'play-move') reply({ type: 'play-failed', gameId, fen: request.fen });
      if (request.type === 'read-board') reply({ type: 'position', gameId });
    }
  });
  new MutationObserver(() => {
    if (markers.length && !document.getElementById('bot-board-coach')) clearMarks();
  }).observe(document.body, { childList: true });
})();
