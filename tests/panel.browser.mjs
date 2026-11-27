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
    const auto = panel.getByRole('checkbox', { name: 'Auto-play my moves' });
    await auto.check();
    await panel.getByText('Waiting for your turn', { exact: true }).first().waitFor();
    assert.deepEqual(await page.evaluate(() => matchFixture.played), []);
    await page.evaluate(() => matchFixture.chess.move('e4'));
    await page.waitForFunction(() => matchFixture.played.length === 1);
    await page.evaluate(() => matchFixture.chess.move(matchFixture.chess.moves()[0]));
    await page.waitForFunction(() => matchFixture.played.length === 2);
    await auto.uncheck();
    await page.evaluate(() => matchFixture.chess.move(matchFixture.chess.moves()[0]));
    await panel.getByText('Black to move · Move 3').waitFor();
    assert.equal(await page.evaluate(() => matchFixture.played.length), 2);

    // Enable while waiting for a reply, then start another game on the same page and board.
    await page.evaluate(() => matchFixture.chess.move(matchFixture.chess.moves()[0]));
    await panel.getByText('White to move · Move 4').waitFor();
    await auto.check();
    await page.evaluate(() => { matchFixture.id++; matchFixture.chess.reset(); });
    await panel.getByText('White to move · Move 1').waitFor();
    assert.equal(await auto.isChecked(), false);
    await page.evaluate(() => { matchFixture.player = null; });
    await panel.getByText('No active player board').waitFor();
    assert.ok(await auto.isDisabled());
    await page.evaluate(() => { matchFixture.player = 'b'; });
    await auto.check();
    await page.evaluate(() => { matchFixture.finished = true; });
    await panel.locator('#auto-status').getByText('Game over').waitFor();
    assert.ok(await auto.isDisabled());
    assert.equal(await auto.isChecked(), false);
    assert.equal(await page.evaluate(() => matchFixture.played.length), 2);

    await page.evaluate(() => {
      matchFixture.id++;
      matchFixture.finished = false;
      matchFixture.player = 'w';
      matchFixture.decline = true;
    });
    await auto.check();
    await panel.locator('#auto-status').getByText('Paused').waitFor();
    assert.equal(await auto.isChecked(), false);
    assert.equal(await page.evaluate(() => matchFixture.played.length), 2);

    if (path !== '/play/computer') {
      await page.evaluate(() => {
        matchFixture.id++;
        matchFixture.decline = false;
        matchFixture.clockOverride = 'w';
      });
      await auto.check();
      await panel.getByText('Black to move · Move 1').waitFor();
      await panel.locator('#auto-status').getByText('Confirming move').waitFor();
      await panel.getByRole('heading', { name: 'Move unconfirmed' }).waitFor();
      assert.equal(await auto.isChecked(), false);
      assert.equal(await page.evaluate(() => matchFixture.played.length), 3);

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
      assert.equal(await page.evaluate(() => matchFixture.played.length), 3);
    }
  });
}
