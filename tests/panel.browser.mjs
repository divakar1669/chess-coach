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

test('panel tracks a replay, preserves keyboard focus and fits short windows', async t => {
  const browser = await chromium.launchPersistentContext('', {
    channel: 'chromium', executablePath: process.env.CHROME_BIN || undefined,
    viewport: { width: 320, height: 390 }, headless: true, reducedMotion: 'reduce',
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--window-size=320,390', `--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  t.after(() => browser.close());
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
