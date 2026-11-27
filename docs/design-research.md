# Chess Coach interface research

Reviewed on 27 November 2026 in desktop Chrome using a signed-out Chess.com replay and public product documentation. The visual measurements describe that replay’s default appearance. The recommendations below are specific to a coach panel that shares the screen with a chessboard.

## Beside the board

The replay used a warm charcoal page (`#302E2B`), a `#312E2B` surface, a translucent black sidebar, system sans-serif text and a leaf-green brand accent (`#81B64C`). Sampling the centers of adjacent squares in its board image gave `#EBECD0` and `#739552`. Use those squares for the miniature replay and reserve the brighter green for the main action or current selection. The panel can use its own knight mark and locally bundled pieces. [Analysis replay](https://www.chess.com/analysis/game/live/129688175007/analysis?move=3) · [Board image used by the replay](https://assets-themes.chess.com/image/9rdwe/200.png)

Label color matters on a green button. Using WCAG relative luminance, white on `#81B64C` measures **2.41:1**. Dark `#24221F` on the same green measures **6.59:1**, above the 4.5:1 threshold for normal-sized text. Use a visible focus outline on keyboard-operated controls. [WCAG contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [Keyboard focus](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html)

## Reading a review

Chess.com’s desktop review introduces the advantage graph and each player’s accuracy, then lets players use arrows for individual moves or jump between key moves. Give the two scores, graph and selected position a clear reading order. Pair the graph cursor with move notation and the evaluation from White’s perspective. Keep named **Blunders** and **Mistakes** controls for anyone who cannot precisely select a chart marker. Give these grades different shapes as well as colors. [Chess.com Game Review](https://support.chess.com/en/articles/8584089-how-does-game-review-work) · [WCAG use of color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)

Chess.com calculates its accuracy score with CAPS2. This extension estimates accuracy using its own formula. Label the score **Coach accuracy** so the source of the number stays clear even when both interfaces are visible. [Chess.com accuracy](https://support.chess.com/en/articles/8708970-how-is-accuracy-in-analysis-determined) · [Chess Coach grading formula](../README.md#what-the-grades-mean)

## Auto-play feedback

Auto-play is an educational experiment in connecting a local chess engine to a browser board. A piece can move on screen while the player’s clock keeps running. Version 1.7.2 uses the position and clock together to decide what the panel should show next. [Project purpose and responsible use](../README.md#fair-play-and-responsible-use)

| Panel label | What it means |
| --- | --- |
| **Waiting for your turn** | Auto-play is on and waiting for the board to allow the player to move. |
| **Practice delay** | In bot practice, the engine has picked a move. The player has one to seven seconds to study it and can turn off Auto-play to take over. |
| **Move delay · 1 s through 7 s** | The panel shows the scheduled wait. Each delayed submission advances the cycle. Turning off Auto-play during the wait cancels the move. |
| **Check the clock** | The visible running clock and the board disagree about whose turn it is. The coach waits. |
| **Confirming move** | The coach has attempted a move. On a bot board it waits for the position to change. On a live board it also checks that the clock matches the side to move. An immediate opponent reply can put the clock back on the player’s side before the panel updates. |
| **Move unconfirmed** | The board rejected the attempt or the panel could not confirm it within two seconds. Auto-play switches off. Check the last move in the move list and whose clock is running before moving manually. |

The browser tests simulate a position changing while the original clock keeps running, and an **Abort** button covering the destination square. In the latter case the test checks that Auto-play pauses and the button receives no press. These tests run locally. They cannot establish why a particular Chess.com game ended. [Browser tests](../tests/panel.browser.mjs) · [Move submission](../extension/board.js) · [Panel confirmation logic](../extension/coach.js)

## Interaction in a small panel

- **Tabs.** Arrow keys can move focus between Position and Game review. Enter or Space activates the focused tab. This lets someone explore the controls without accidentally starting an engine analysis. The W3C tab pattern recommends automatic activation only when switching has no noticeable latency. [Tabs pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/)
- **Graph.** Arrow keys should step through reviewed moves, Home and End should reach the bounds, and the accessible value should identify the selected move. A standard move picker provides another route to the same position. [Slider pattern](https://www.w3.org/WAI/ARIA/apg/patterns/slider/)
- **Size and reach.** Check the panel at 320 CSS pixels wide and at short window heights. Keep actions reachable by vertical scrolling, allow labels to wrap and provide at least 24 × 24 CSS pixels for standalone pointer targets. Chessboards are inherently two-dimensional, but the surrounding controls can reflow. [WCAG reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) · [Target size and spacing](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
