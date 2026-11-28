// Run with playwright-core and a desktop Chromium build that supports unpacked extensions.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { Chess } from '../extension/chess.js/chess.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const extension = resolve(process.argv[2] || 'extension');

// This replay deliberately starts on Black's second move, with Black at the bottom.
const chess = new Chess();
chess.loadPgn('[White "WhitePlayerWithALongName"]\n[Black "BlackPlayerWithALongName"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0');
const moves = chess.history({ verbose: true }).map((move, index) => ({
  ids: { line: 0, move: index }, fen: move.after,
}));

async function launchBrowser(t) {
  const browser = await chromium.launchPersistentContext('', {
    channel: 'chromium', executablePath: process.env.CHROME_BIN || undefined,
    viewport: { width: 320, height: 390 }, headless: true, reducedMotion: 'reduce',
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--window-size=320,390', `--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  t.after(() => browser.close());
  return browser;
}

test('panel tracks a replay, preserves keyboard focus and fits short windows', async t => {
  const browser = await launchBrowser(t);
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const url = 'https://www.chess.com/coach-ui-fixture';
  await page.route(url, route => route.fulfill({ contentType: 'text/html', body: `<!doctype html>
    <wc-chess-board class="flipped" style="display:block;margin-left:20px;width:min(64vw,580px);aspect-ratio:1"></wc-chess-board>` }));
  await page.goto(url);
  await page.evaluate(({ pgn, moves }) => {
    let selected = 3;
    document.querySelector('wc-chess-board').game = {
      getFEN: () => moves[selected].fen, getPGN: () => pgn, getResult: () => '1-0',
      getLine: () => moves, getSelectedNode: () => moves[selected], selectNode: (_, index) => { selected = index; },
    };
  }, { pgn: chess.pgn(), moves });
  const host = page.locator('#bot-board-coach');
  const panel = await (await host.elementHandle()).contentFrame();
  const byId = id => panel.locator(`#${id}`);
  await byId('hint').click();
  assert.ok(await byId('auto').isVisible());
  assert.ok(await byId('auto').isDisabled());
  assert.ok(await byId('move-delay').isHidden());
  await byId('piece').waitFor({ state: 'visible' });
  assert.match(await byId('piece-square').textContent(), /^[a-h][1-8]$/);
  assert.match(await byId('elapsed').textContent(), /^\d+ ms$/);
  await byId('position-tab').press('ArrowRight');
  assert.ok(await byId('review-tab').evaluate(e => e === document.activeElement));
  assert.ok(await byId('review-view').isHidden());
  await byId('review-tab').press('Enter');
  await panel.waitForFunction(() => document.querySelector('#review-status').textContent.includes('moves reviewed in'));
  assert.equal(await byId('review-moves').inputValue(), '3');
  assert.match(await byId('review-board').getAttribute('aria-label'), /Black at the bottom/);

  await page.evaluate(() => {
    const board = document.querySelector('wc-chess-board');
    board.game.selectNode(0, 5);
    board.classList.remove('flipped');
  });
  await panel.waitForFunction(() => document.querySelector('#review-moves').value === '5');
  assert.match(await byId('review-board').getAttribute('aria-label'), /White at the bottom/);
  await byId('review-graph').press('End');
  await page.waitForFunction(() => document.querySelector('wc-chess-board').game.getSelectedNode().ids.move === 6);
  assert.equal(await byId('review-next').isDisabled(), true);
  assert.equal(await byId('graph-score').textContent(), 'White mates');

  await panel.waitForFunction(() => innerWidth <= 296);
  assert.ok(await host.evaluate(e => e.getBoundingClientRect().height <= innerHeight - 24));
  assert.ok(await panel.evaluate(() => {
    const body = document.querySelector('#view-scroll');
    return body.scrollWidth <= body.clientWidth && body.scrollHeight > body.clientHeight;
  }));
  await byId('settings-toggle').click();
  assert.ok(await byId('review-mode').isVisible());
  const recheck = panel.getByRole('switch', { name: 'Recheck top swings' });
  assert.ok(await recheck.isChecked());
  await recheck.press('Space');
  assert.equal(await recheck.isChecked(), false);
  await byId('review-mode').selectOption('standard');
  await byId('review-run').click();
  await panel.getByRole('button', { name: 'Cancel review' }).click();
  await panel.waitForFunction(() => document.querySelector('#review-status').textContent.includes('cancelled'));
  await byId('review-run').press('Escape');
  assert.equal(await byId('toggle').getAttribute('aria-expanded'), 'false');
  assert.ok(await byId('toggle').evaluate(e => e === document.activeElement));
  await byId('toggle').press('Enter');
  await byId('position-tab').click();
  assert.ok(await byId('hint').isVisible());
  assert.equal(await panel.evaluate(() => document.querySelector('#view-scroll').scrollTop), 0);
  assert.deepEqual(errors, []);
});

test('Adaptive Stockfish uses the opponent rating for each search', async t => {
  const browser = await launchBrowser(t);
  const page = await browser.newPage();
  const url = 'https://www.chess.com/game/live/123';
  await page.route(url, route => route.fulfill({ contentType: 'text/html', body: `<!doctype html>
    <main id="board-layout-main">
      <div id="board-layout-player-top"><span class="rating-score-rating">1700</span></div>
      <wc-chess-board class="flipped" style="display:block;width:200px;height:200px"></wc-chess-board>
      <div id="board-layout-player-bottom"><span class="cc-user-rating-white">(1450)</span></div>
    </main>` }));
  await page.goto(url);
  await page.evaluate(fen => {
    const board = document.querySelector('wc-chess-board');
    board.game = { getFEN: () => fen, getPlayingAs: () => 'b' };
  }, chess.history({ verbose: true })[0].after);
  const panel = await (await page.locator('#bot-board-coach').elementHandle()).contentFrame();
  await panel.locator('#hint').click();
  await panel.waitForFunction(() => document.querySelector('#elapsed').textContent.endsWith(' ms'));
  await panel.evaluate(() => {
    window.engineCommands = [];
    const postMessage = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...args) {
      window.engineCommands.push(args[0]);
      return postMessage.apply(this, args);
    };
  });
  const select = panel.getByRole('combobox', { name: 'Engine', exact: true });
  await select.selectOption({ label: 'Adaptive Stockfish' });
  async function expectSearch(pair, target, suffix = '') {
    await panel.getByText(pair, { exact: true }).waitFor();
    await panel.getByText(`Engine target ${target}${suffix}`, { exact: true }).waitFor();
    await panel.waitForFunction(elo => {
      const cmds = window.engineCommands;
      const i = cmds.lastIndexOf('go movetime 350');
      return cmds[i - 3] === 'setoption name UCI_LimitStrength value true' &&
        cmds[i - 2] === `setoption name UCI_Elo value ${elo}` && cmds[i - 1].startsWith('position ') &&
        document.querySelector('#elapsed').textContent.endsWith(' ms');
    }, target, { timeout: 5000 });
  }
  await expectSearch('You 1450 · Opponent 1700', 1700);
  // Recorded ratings take priority even if the cards show a different value.
  await page.evaluate(() => {
    document.querySelector('wc-chess-board').game.getHeaders = () => ({ WhiteElo: '800', BlackElo: '3510' });
  });
  await expectSearch('You 3510 · Opponent 800', 1320, ' · engine limit');
  await page.evaluate(() => { document.querySelector('wc-chess-board').game.getPlayingAs = () => 'w'; });
  await expectSearch('You 800 · Opponent 3510', 3190, ' · engine limit');
  await page.evaluate(() => {
    const game = document.querySelector('wc-chess-board').game;
    delete game.getHeaders;
    delete game.getPlayingAs;
    game.getPGN = () => '[WhiteElo "1800"]\n[BlackElo "1900"]\n\n1. e4 *';
  });
  await expectSearch('White 1800 · Black 1900', 1800);
  await page.evaluate(() => {
    delete document.querySelector('wc-chess-board').game.getPGN;
    document.querySelector('#board-layout-player-top').textContent = '';
    document.querySelector('#board-layout-player-bottom').textContent = '';
  });
  await expectSearch('White — · Black —', 1500, ' · default');
  await panel.evaluate(() => { window.engineCommands.length = 0; });
  await select.selectOption('stockfish');
  await panel.waitForFunction(() => window.engineCommands.includes('go movetime 350') &&
    document.querySelector('#elapsed').textContent.endsWith(' ms'));
  assert.ok(await panel.locator('#adaptive-ratings').isHidden());
  assert.ok(await panel.evaluate(() => !window.engineCommands.some(cmd => cmd.includes('UCI_Elo'))));
});

for (const path of ['/game/123', '/game/live/123', '/play/computer']) {
  test(`Auto-play waits for Black, plays successive turns, and disarms on ${path}`, async t => {
    const browser = await launchBrowser(t);
    const page = await browser.newPage();
    await page.setViewportSize({ width: 900, height: 640 });
    page.setDefaultTimeout(8000);
    await page.route('https://www.chess.com/**', route => {
      if (route.request().url().endsWith('/fixture-chess.mjs')) {
        return route.fulfill({ path: resolve('extension/chess.js/chess.mjs'), contentType: 'text/javascript' });
      }
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><wc-chess-board style="display:block;width:270px;height:270px"></wc-chess-board>' });
    });
    await page.goto(`https://www.chess.com${path}`);
    await page.evaluate(async () => {
      const { Chess } = await import('/fixture-chess.mjs');
      const chess = new Chess();
      const board = document.querySelector('wc-chess-board');
      const live = !location.pathname.includes('computer');
      const clocks = document.createElement('div');
      clocks.innerHTML = '<span class="clock-component clock-white"></span><span class="clock-component clock-black"></span>';
      if (live) board.after(clocks);
      board.classList.toggle('flipped', location.pathname === '/game/123');
      const state = window.matchFixture = { chess, player: 'b', id: 1, played: [], finished: false };
      let preview, selected;
      function submit(move) {
        if (state.decline) return false;
        if (chess.turn() !== state.player) throw Error('Out of turn');
        state.played.push(chess.move(move).san);
        state.playedAt = performance.timeOrigin + performance.now();
      }
      board.addEventListener('pointerdown', event => {
        const r = board.getBoundingClientRect();
        const x = Math.floor((event.clientX - r.left) * 8 / r.width);
        const y = Math.floor((event.clientY - r.top) * 8 / r.height);
        const flipped = board.classList.contains('flipped');
        const square = 'abcdefgh'[flipped ? 7 - x : x] + (flipped ? y + 1 : 8 - y);
        if (selected) { submit({ from: selected, to: square }); selected = null; }
        else selected = square;
      });
      board.game = {
        getFEN: () => {
          for (const clock of clocks.children) {
            const side = clock.classList.contains('clock-white') ? 'w' : 'b';
            clock.classList.toggle('clock-player-turn', side === (state.clockOverride || chess.turn()));
          }
          return (preview || chess).fen();
        }, getGameId: () => state.id,
        getPlayingAs: () => state.player, getTurn: () => (preview || chess).turn(),
        isAtEndOfLine: () => true, isGameOver: () => state.finished,
        getMode: () => ({ isAllowedToMove: () => chess.turn() === state.player }),
        getLegalMoves: () => chess.moves({ verbose: true }),
        move: move => {
          if (!live) return submit(move);
          // A local board update can advance the display while the match still awaits a move.
          preview = new Chess(chess.fen());
          preview.move(move);
        },
      };
    });
    const panel = page.frameLocator('#bot-board-coach');
    const auto = panel.getByRole('switch', { name: 'Auto-play my moves', exact: true });
    const bot = path === '/play/computer';
    const delay = panel.getByRole('switch', { name: bot ? 'Practice delay 1–7 s' : 'Delay moves 1–7 s', exact: true });
    const countdown = panel.getByRole('timer', { name: 'Time until Auto-play moves' });
    const status = panel.locator('#auto-status');
    const waiting = seconds => status.getByText(bot ? 'Practice delay' : `Move delay · ${seconds} s`, { exact: true });
    await status.evaluate(el => {
      new MutationObserver(() => {
        if (el.textContent.startsWith('Move delay ·')) performance.mark('player-delay-start');
      }).observe(el, { childList: true });
    });
    assert.equal(await delay.isChecked(), false);
    // Exercise the upper endpoint of the random practice delay on demand.
    if (bot) await delay.evaluate(() => { Math.random = () => 0.99999; });
    await panel.locator('#move-delay-name').click();
    assert.ok(await delay.isChecked());
    await auto.focus();
    await auto.press('Space');
    assert.ok(await auto.isChecked());
    await panel.getByText('Waiting for your turn', { exact: true }).first().waitFor();
    assert.ok(await countdown.isHidden());
    assert.deepEqual(await page.evaluate(() => matchFixture.played), []);
    await page.evaluate(() => matchFixture.chess.move('e4'));
    await waiting(1).waitFor();
    const initial = await countdown.innerText();
    assert.match(initial, /^[0-7]\.\d s left$/);
    assert.ok(parseFloat(initial) > (bot ? 6 : 0) && parseFloat(initial) <= (bot ? 7 : 1));
    await countdown.filter({ hasText: initial }).waitFor({ state: 'hidden' });
    const remaining = parseFloat(await countdown.innerText({ timeout: 500 }));
    assert.ok(remaining >= 0 && remaining < parseFloat(initial));
    await auto.uncheck();
    assert.ok(await countdown.isHidden());
    assert.ok(await panel.locator('#delay-range').isVisible());
    await page.waitForTimeout(bot ? 7200 : 2200);
    assert.deepEqual(await page.evaluate(() => matchFixture.played), []);

    // Reuse the cached engine result to measure only the selected delay and submission.
    const started = await auto.evaluate(input => {
      const now = performance.timeOrigin + performance.now();
      input.click();
      return now;
    });
    await waiting(1).waitFor();
    await page.waitForFunction(() => matchFixture.played.length === 1);
    assert.ok(await countdown.isHidden());
    const elapsed = await page.evaluate(() => matchFixture.playedAt) - started;
    const firstWaitMs = bot ? 7000 : 1000;
    assert.ok(elapsed >= firstWaitMs - 10 && elapsed < firstWaitMs + 800, `Move took ${elapsed} ms on ${path}`);
    const subsequentWaits = bot ? [null] : [2, 3, 4, 5, 6, 7, 1];
    let played = 1;
    for (const seconds of subsequentWaits) {
      await page.evaluate(() => matchFixture.chess.move(matchFixture.chess.moves()[0]));
      await waiting(seconds).waitFor();
      if (bot) await delay.uncheck();
      await page.waitForFunction(count => matchFixture.played.length === count, ++played);
      if (!bot) {
        const scheduled = await status.evaluate(() => performance.timeOrigin + performance.getEntriesByName('player-delay-start').at(-1).startTime);
        const duration = await page.evaluate(() => matchFixture.playedAt) - scheduled;
        assert.ok(duration >= seconds * 1000 - 10 && duration < seconds * 1000 + 800, `${seconds} s delay took ${duration} ms on ${path}`);
      }
    }
    await auto.uncheck();
    await page.evaluate(() => matchFixture.chess.move(matchFixture.chess.moves()[0]));
    await panel.getByText(`Black to move · Move ${played + 1}`).waitFor();
    assert.equal(await page.evaluate(() => matchFixture.played.length), played);

    // Enable while waiting for a reply, then start another game on the same page and board.
    await page.evaluate(() => matchFixture.chess.move(matchFixture.chess.moves()[0]));
    await panel.getByText(`White to move · Move ${played + 2}`).waitFor();
    await delay.check();
    await auto.check();
    await page.evaluate(() => { matchFixture.id++; matchFixture.chess.reset(); });
    await panel.getByText('White to move · Move 1', { exact: true }).waitFor();
    assert.equal(await auto.isChecked(), false);
    assert.equal(await delay.isChecked(), false);
    await page.evaluate(() => { matchFixture.player = null; });
    await panel.getByText('No active player board').waitFor();
    assert.ok(await auto.isDisabled());
    await page.evaluate(() => { matchFixture.player = 'b'; });
    await auto.check();
    await page.evaluate(() => { matchFixture.finished = true; });
    await panel.locator('#auto-status').getByText('Game over').waitFor();
    assert.ok(await auto.isDisabled());
    assert.equal(await auto.isChecked(), false);
    assert.equal(await page.evaluate(() => matchFixture.played.length), played);

    await page.evaluate(() => {
      matchFixture.id++;
      matchFixture.finished = false;
      matchFixture.player = 'w';
      matchFixture.decline = true;
    });
    await auto.check();
    await panel.locator('#auto-status').getByText('Paused').waitFor();
    assert.equal(await auto.isChecked(), false);
    assert.equal(await page.evaluate(() => matchFixture.played.length), played);

    if (path !== '/play/computer') {
      await page.evaluate(() => {
        matchFixture.id++;
        matchFixture.decline = false;
        matchFixture.clockOverride = 'w';
      });
      await status.getByText('Off', { exact: true }).waitFor();
      await delay.check();
      await auto.check();
      await waiting(1).waitFor();
      await delay.uncheck();
      await panel.getByText('Black to move · Move 1').waitFor();
      await panel.locator('#auto-status').getByText('Confirming move').waitFor();
      await panel.getByRole('heading', { name: 'Move unconfirmed' }).waitFor();
      assert.equal(await auto.isChecked(), false);
      assert.equal(await page.evaluate(() => matchFixture.played.length), played + 1);

      await page.evaluate(() => {
        matchFixture.id++;
        matchFixture.chess.reset();
        const board = document.querySelector('wc-chess-board');
        board.style.position = 'relative';
        const abort = document.createElement('button');
        abort.textContent = 'Abort game';
        abort.style.cssText = 'position:absolute; inset:0; width:100%; height:100%';
        matchFixture.abortPresses = 0;
        abort.onpointerdown = () => { matchFixture.abortPresses++; };
        board.append(abort);
      });
      await auto.check();
      await panel.getByRole('heading', { name: 'Move unconfirmed' }).waitFor();
      assert.equal(await page.evaluate(() => matchFixture.abortPresses), 0);
      assert.equal(await page.evaluate(() => matchFixture.played.length), played + 1);
    } else {
      // Exercise the lower endpoint for the remaining practice turns.
      await delay.evaluate(() => { Math.random = () => 0; });
      await page.evaluate(() => { matchFixture.id++; matchFixture.decline = false; });
      await status.getByText('Off', { exact: true }).waitFor();
      await delay.check();
      await auto.check();
      await status.getByText('Practice delay', { exact: true }).waitFor();
      await auto.uncheck();
      await page.waitForTimeout(1200);
      assert.equal(await page.evaluate(() => matchFixture.played.length), 2);

      // The search result is cached, so checking Auto-play starts the practice wait immediately.
      await auto.evaluate(input => { window.practiceStarted = performance.now(); input.click(); });
      await status.getByText('Practice delay', { exact: true }).waitFor();
      await page.waitForFunction(() => matchFixture.played.length === 3);
      const elapsed = await auto.evaluate(() => performance.now() - window.practiceStarted);
      assert.ok(elapsed >= 990 && elapsed < 1800, `Bot practice move took ${elapsed} ms`);

      await page.evaluate(() => matchFixture.chess.move(matchFixture.chess.moves()[0]));
      await status.getByText('Practice delay', { exact: true }).waitFor();
      await page.evaluate(() => { matchFixture.id++; matchFixture.chess.reset(); });
      await status.getByText('Off', { exact: true }).waitFor();
      assert.equal(await delay.isChecked(), false);
      await page.waitForTimeout(1200);
      assert.equal(await page.evaluate(() => matchFixture.played.length), 3);
    }
  });
}
