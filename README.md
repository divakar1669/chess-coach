# Chess Coach

I built Chess Coach for fun and for educational purposes. I wanted to see how a chess engine chooses a move and learn from the moves I missed. Try a piece hint before revealing the engine’s choice, or click a blunder on the evaluation graph to revisit a finished game.

The hints, Auto-play experiment and game review are all part of that learning project. The engines run on your device, and Chess Coach uses its own scoring formula. The project is independent of Chess.com.

## Fair play and responsible use

**Before using Chess Coach on Chess.com.** This extension reads the displayed board and suggests moves. It includes an Auto-play control on computer and live player boards. Chess.com’s guidance says browser extensions should avoid engine analysis, move suggestions, and automation. Keep this version disabled on Chess.com unless Chess.com grants a written exception covering those features. [Chess.com’s guidance for browser extensions](https://support.chess.com/en/articles/9650547-what-is-the-pubapi-and-how-do-i-use-it#h_465d2118a8) · [Research for version 1.6.0](docs/fair-play-research.md)

**Games against people.** Choose your own moves in Live and Daily games. Wait until your game ends before using an engine to analyze any of its positions, including in a separate analysis tab. A piece hint or a blunder check counts as assistance even if you choose the move yourself. The panel can display these controls during play. [Chess.com Fair Play Policy](https://www.chess.com/legal/fair-play)

**Bot games and site access.** Chess.com exempts games against its own computer bots from the Fair Play Policy. Its browser-extension guidance and its User Agreement still apply, including restrictions on automation and access to site content. [Fair Play Policy](https://www.chess.com/legal/fair-play) · [User Agreement, §§4.C–D](https://www.chess.com/legal/user-agreement)

**Intellectual property.** Respect applicable law and the rights of Chess.com and other creators. This project grants no permission to tamper with Chess.com, bypass access controls, or copy or redistribute anyone else’s code, artwork, or content without the necessary rights. The bundled components retain their respective licenses. [Third-party credits](#third-party-credits)

**Warranty and liability.** The author provides Chess Coach “as is.” To the extent permitted by applicable law, the author disclaims warranties and liability for losses arising from use, misuse, or redistribution of the software. Any rights or liabilities that cannot legally be waived remain in effect.

**[Download Chess Coach 1.8.0](previous-versions/Chess-Coach-1.8.0.zip?raw=true)** · [Previous versions](#previous-versions) · [Watch hints and Adaptive Stockfish](#watch-a-hint) · [Watch bot practice](#bot-practice) · [Install and try a hint](#install-and-try-your-first-hint) · [Review a finished game](#review-a-finished-game)

## Will it run on my computer?

The same ZIP is designed for **Windows, macOS, and Linux** with **desktop Google Chrome 111 or later**. Stockfish 18 runs as WebAssembly and Lozza 11 runs as JavaScript. Both engines are bundled and run on your computer. You can use the extension without installing Node.js, setting up a server, or getting an API key.

Chess Coach has been tested in Chrome on an Apple Silicon Mac. Native Windows and Linux testing is still pending.

## Watch a hint

Can you find White’s move after **2…c5**? This 21-second replay shows the piece hint and the capture. Watch the **Engine target** when **Adaptive Stockfish** is selected. On White’s turn, Black’s 3282 rating puts the target at Stockfish’s 3190 limit. After White captures, the target changes to White’s 3015 rating. [Still image of the move and ratings](docs/chess-coach.png)

![Chess Coach 1.8.0 replay. Piece hint outlines d4 and Show move marks the capture on c5. Selecting Adaptive Stockfish shows both ratings. Advancing the replay changes the engine target from 3190 to 3015. Hide move clears the hints, and the header and Escape fold the panel.](docs/replay-hints.gif)

## Install and try your first hint

1. Extract the downloaded ZIP into a folder you plan to keep. If you cloned this repository, use its `extension/` folder directly.
2. Open `chrome://extensions`, turn on **Developer mode**, and click **Load unpacked**. Select the folder that directly contains `manifest.json`. Chrome reads from this folder each time it starts.
3. Open this [completed game after 2. d4](https://www.chess.com/analysis/game/live/129688175007/analysis?move=3). If the tab was already open, refresh it. Look for **Chess Coach** beside the board. The panel prefers the lower-right corner and can dock on the left when there is more room there.
4. Click **Piece hint**. The panel shows the piece’s picture, name and square. The board outlines its starting square. Decide where you would move it, then click **Show move** to see the destination and any expected reply.
5. Step forward one move in the replay. The coach updates to the displayed position. Use **Hide move** to try again on your own. Click the **Chess Coach** header to collapse or reopen the panel. Pressing **Escape** inside the panel also collapses it.

### Bot practice

In the **Position** tab, the **Auto-play my moves** switch sits directly below the hint buttons. Each new game starts with it off. Click anywhere on its row, or focus the switch and press **Space**, to let the engine play your turns. Switch it off to take over. [Fair play and responsible use](#fair-play-and-responsible-use) · [Play Computer](https://www.chess.com/play/computer)

For a moment to study each suggestion, switch on **Practice delay** before enabling Auto-play in **Play Computer**. After the engine chooses a move, the panel waits a randomly selected one to seven seconds before playing it. The delay switch shows the time remaining, for example **1.4 s left**. **Search time** measures only the engine’s work. Turning off Auto-play during the pause cancels the pending move.

The 15-second demo shows the countdown before White plays **e4**. After the bot replies **…c6**, switching off Auto-play during the next countdown leaves White’s move to you. [Still image of the countdown](docs/position-controls.png)

![Chess Coach 1.8.0 bot practice. Practice delay and Auto-play my moves are switched on. The countdown runs, White plays e4, and the bot replies c6. Switching Auto-play off cancels the next move while its suggestion stays visible.](docs/bot-practice.gif)

### Test player-board timing

On an active player board, switch on **Delay moves** in the **Position** tab, then enable **Auto-play my moves**. After the engine chooses a move, a countdown beside **Delay moves** shows how long you have before it plays. The first delayed move waits one second. Each subsequent delayed move waits one second longer, up to seven seconds, then the cycle starts again at one. **Search time** measures the engine calculation separately. Switch off **Auto-play my moves** during a wait to cancel the move, or switch off **Delay moves** to play it immediately. A new game resets both controls and the sequence.

## Review a finished game

1. Open a completed standard game on Chess.com. If the game page shows only a summary, open its **Analysis** board. Select **Game review** in Chess Coach. The panel expands and starts analyzing the moves from the board. You can open it anywhere in the replay.
2. Click the **evaluation graph** to visit a move on both the main replay and the coach’s board. The score beside the graph is in pawns from White’s perspective. A positive number favors White, a negative number favors Black, and the dashed line is even. The graph caps its height at ±5 pawns and prints the full score or forced mate for the selected move.
3. Click a **coral diamond** to visit a blunder or a **gold dot** to visit a mistake. The **Blunders** and **Mistakes** buttons cycle through that grade. You can also focus the graph and use the arrow keys, Home or End, or choose a move by name below the graph.
4. Compare **Played** and **Best** on the coach’s board. It follows the orientation of the main board. Selecting a reviewed main-line move on Chess.com also updates the graph and move detail. The two **Coach accuracy** percentages update as Stockfish grades each side’s moves. The footer reports elapsed time.
5. To change search time, open **Settings**, choose **Quick** (100 ms per position) or **Standard** (350 ms), then click **Review again**. **Recheck top swings** gives Stockfish 750 ms per position on either side of up to three suspect moves. Their grades and graph markers can change during that pass.

<img src="docs/game-review.png" width="394" alt="A blunder selected on the evaluation graph, with both players’ accuracy, the replay position and the engine’s alternative.">

On an Apple M4 Pro in Chrome, one 56-move game (112 individual moves) took **15.9 seconds in Quick** and **44.1 seconds in Standard**, including the deeper rechecks. Review duration depends mainly on the move count and search setting. The available CPU time affects how far Stockfish can search. [Benchmark game](https://www.chess.com/game/live/129688175007)

### What the grades mean

Chess Coach uses Stockfish 18 and an independent scoring formula. It estimates expected points for the player to move as `1 / (1 + exp(-0.00368208 × centipawns))` and converts the following position’s score back to the same player’s perspective. The engine’s first choice gets **Best**. Other moves grade **Excellent**, **Good**, **Inaccuracy**, **Mistake** or **Blunder** at estimated losses of 0, 0.02, 0.05, 0.10 and 0.20 expected points, respectively. Mate and drawn terminal positions are handled explicitly.

**Coach accuracy** is the average of `100 × exp(-4 × loss)` over each side’s reviewed moves. It updates while the review runs. Chess.com uses rating-dependent expected points, additional rules for labels such as Brilliant, and CAPS2 for its accuracy score. Agreement with Chess.com must be measured against graded games. [Chess.com move classifications](https://support.chess.com/en/articles/8572705-how-are-moves-classified-what-is-a-blunder-or-brilliant-etc) · [CAPS2](https://support.chess.com/en/articles/8708970-how-is-accuracy-in-analysis-determined)

### Compare against already-reviewed games

Save each game as a PGN beside a `references.json` file. For each game, record **every** ply Chess.com marked Mistake or Blunder. Count individual moves from 1, starting with the first recorded move. For a normal starting position, White’s second move is ply 3. An empty list means you checked the whole review and found zero flags. The following illustrates the file format.

```json
[{ "pgn": "my-game.pgn", "flaggedPlies": [3, 18] }]
```

Run `node tools/compare-reviews.mjs path/to/references.json` with Node 18 or later. The tool runs both speeds locally with rechecks enabled. It reports extra and missed flags by ply, **precision** (how many of our flags Chess.com also flagged) and **recall** (how many of Chess.com’s flags we caught). To test a 90% target, check both percentages on a representative set of games held out from tuning. A plain PGN or a game-level accuracy percentage alone cannot supply those reference labels.

## Engines and search time

Use **Position → Engine** to choose **Stockfish 18**, **Adaptive Stockfish**, or **Lozza 11**. With a hint visible, switching runs the selected engine on the same position. Chrome remembers your choice across refreshes when browser storage is available.

**Adaptive Stockfish** reads the two ratings from the game headers or the player cards beside the board. The panel shows your rating, your opponent’s rating, and the strength target sent to Stockfish. For example, if you’re rated 1450 and your opponent is rated 1700, the target is 1700. In a replay where your side is unknown, the panel labels the players White and Black and uses the rating of the opponent of the side to move.

The bundled Stockfish accepts Elo targets from **1320 to 3190**. A rating outside that range uses the closest supported value. If your opponent’s rating is unavailable, the panel shows **Engine target 1500 · default**. Stockfish’s Elo scale is approximate and can differ from Chess.com ratings. Game review always uses full-strength Stockfish.

All three options get a **350 ms search budget**. **Search time** shows the actual elapsed time from submitting the position to receiving a move. Board detection and engine startup happen before that measurement. A forced move can return early, and a faster CPU can explore more positions within the same budget. Revealing a move after a piece hint reuses that search.

## If the panel is missing or waiting

| What you see | What to try |
| --- | --- |
| Chrome cannot find the manifest | Extract the ZIP first. Open the selected folder and check that `manifest.json` is directly inside it. |
| The panel is missing after installation or an edit | Check that Chess Coach is enabled in `chrome://extensions`. Click **Reload** on its card and refresh the Chess.com tab. |
| The compact panel says **Waiting for a position** | Open a replay, puzzle, opening or analysis page with an interactive standard chessboard. A static diagram has no position for the extension to read. |
| The panel follows a different board | On pages with several boards, click the visible board you want to study. |
| **Confirming move** or **Move unconfirmed** | On a live board, the coach checks that the position advanced and the running clock agrees with the new turn. If it cannot confirm the move within two seconds, it switches Auto-play off. Check the move list. If the move is missing and your clock is running, play it yourself. If the game has already ended, check the result message on Chess.com. [How move confirmation works](docs/design-research.md#auto-play-feedback) |

## How the extension works

The panel uses the colors of Chess.com’s default dark replay and green board. The design notes record the sampled colors, button contrast and keyboard interactions. [Interface research](docs/design-research.md)

| File | Purpose |
| --- | --- |
| [`extension/manifest.json`](extension/manifest.json) | Declares the Chrome extension and the Chess.com pages where it runs. |
| [`extension/board.js`](extension/board.js) | Reads the displayed board and move history, draws square markers, and checks the player, turn and position before each automatic move. It can also read interactive boards in same-origin frames. |
| [`extension/mount.js`](extension/mount.js) | Places and sizes the coach panel on the page. |
| [`extension/coach.html`](extension/coach.html) and [`extension/coach.js`](extension/coach.js) | Display suggestions and timing, manage the selected engine, and discard results after the board or engine changes. |
| [`extension/engines.js`](extension/engines.js) | Lists the bundled engine workers and their search budgets. |
| [`extension/review.mjs`](extension/review.mjs), [`extension/review-ui.mjs`](extension/review-ui.mjs) and [`extension/review-graph.mjs`](extension/review-graph.mjs) | Parse finished games, evaluate and grade moves, and display the interactive review. |

When Chess.com supplies the move history, the coach sends the engine the starting position and the moves leading to the selected point. Otherwise it sends the displayed position as [Forsyth–Edwards Notation (FEN)](https://www.chessprogramming.org/Forsyth-Edwards_Notation). The extension reads Chess.com’s own board methods, so a website change can affect board detection.

### Add an engine

1. Put your browser-compatible engine worker, dependencies and license under `extension/`. A custom algorithm can use a worker wrapper that implements the [Universal Chess Interface (UCI)](https://backscattering.de/chess/uci/).
2. Add an entry to the `engines` array in `extension/engines.js`. For a worker at `extension/my-engine/worker.js`, use the following entry.

   ```js
   { id: 'my-engine', name: 'My engine', script: 'my-engine/worker.js', search: 'go movetime 350' }
   ```

3. Reload the extension, refresh the replay and select **My engine**. Try a hint, step forward, and switch back to Stockfish. The illustration and marked squares should follow the displayed position.

The worker exchanges UCI strings via `postMessage`. It responds to `uci` with `uciok` and `isready` with `readyok`. It accepts `position fen <FEN>` with an optional `moves` list. On `go`, it returns a move such as `bestmove g1f3`, optionally followed by `ponder g8f6`. Use `bestmove 0000` when no legal move exists. On `stop`, finish the pending search and send its `bestmove` so the next search can start.

### Test a local change

Run `node --test tests/review.test.mjs` for the grading and timeline checks. To exercise the panel in a browser, install `playwright-core` for development and run `npx playwright-core install chromium`, then `node tests/panel.browser.mjs`. The browser test opens a local replay fixture and runs the packaged Stockfish engine. An optional directory argument lets you test an extracted release, and `CHROME_BIN` can point to an existing Chromium executable that supports unpacked extensions.

### Package or publish your own copy

To package a committed version locally, run this command from the repository root. The resulting ZIP contains the extension with `manifest.json` at the top level. Extract it into a new folder and follow the installation steps above to check the package.

```sh
git archive --format=zip --output=previous-versions/chess-coach-extension.zip HEAD:extension
```

To publish the repository yourself, create an empty repository on your Git host. When you’re ready, replace `YOUR_REMOTE_URL` with its URL and run these commands from the project root.

```sh
git remote add origin YOUR_REMOTE_URL
git push -u origin main
```

## Previous versions

Choose a ZIP below and follow the [installation steps](#install-and-try-your-first-hint). Releases 1.1.0 through 1.4.0 use the original Board Coach name.

| Release | Downloads, newest first |
| --- | --- |
| Current | [1.8.0](previous-versions/Chess-Coach-1.8.0.zip?raw=true) |
| 1.7 | [1.7.8](previous-versions/Chess-Coach-1.7.8.zip?raw=true) · [1.7.7](previous-versions/Chess-Coach-1.7.7.zip?raw=true) · [1.7.6](previous-versions/Chess-Coach-1.7.6.zip?raw=true) · [1.7.5](previous-versions/Chess-Coach-1.7.5.zip?raw=true) · [1.7.4](previous-versions/Chess-Coach-1.7.4.zip?raw=true) · [1.7.3](previous-versions/Chess-Coach-1.7.3.zip?raw=true) · [1.7.2](previous-versions/Chess-Coach-1.7.2.zip?raw=true) · [1.7.1](previous-versions/Chess-Coach-1.7.1.zip?raw=true) · [1.7.0](previous-versions/Chess-Coach-1.7.0.zip?raw=true) |
| 1.1–1.6 | [1.6.0](previous-versions/Chess-Coach-1.6.0.zip?raw=true) · [1.5.0](previous-versions/Chess-Coach-1.5.0.zip?raw=true) · [1.4.0](previous-versions/Board-Coach-1.4.0.zip?raw=true) · [1.3.0](previous-versions/Board-Coach-1.3.0.zip?raw=true) · [1.2.0](previous-versions/Board-Coach-1.2.0.zip?raw=true) · [1.1.0](previous-versions/Board-Coach-1.1.0.zip?raw=true) |

## To-do list

- [ ] **Blunder practice** — Let players retry a blunder from the position before the mistake, ask for a piece hint, and compare their attempt with the engine’s move.
- [ ] **Side-by-side engine comparison** — Show Stockfish and Lozza’s suggested moves and elapsed search times for the same position.
- [ ] **Faster game review** — Benchmark the time to the first reviewed move and the time to finish the game review, then reduce both.

## Third-party credits

- **chess.js 1.4.0** parses PGN, validates standard moves and reconstructs review positions. [BSD-2-Clause license](extension/chess.js/LICENSE) · [Upstream](https://github.com/jhlywa/chess.js/tree/v1.4.0)
- **Stockfish 18** uses the single-threaded lite build from `stockfish@18.0.0`. [Authors](extension/stockfish/AUTHORS) · [GPLv3 license](extension/stockfish/Copying.txt) · [Corresponding source](https://github.com/nmrugg/stockfish.js/tree/3f5d4d17bee569cbec41d5f6abed23717eb17c01)
- **Lozza 11** uses the upstream JavaScript release with embedded weights. [License](extension/lozza/LICENCE) · [Upstream release](https://github.com/op12no2/lozza/releases/tag/v11.0)
- **Chessnut** piece illustrations are by Alexis Luengas, converted to 128 px PNGs for the panel. [Copyright](extension/pieces/COPYRIGHT.txt) · [Apache 2.0 license](extension/pieces/LICENSE.txt) · [Original artwork](https://github.com/LexLuengas/chessnut-pieces/tree/2b8eaf14a31edad7e9deb53b1473e1d4857868a9)
