// The engine evaluates for the side to move. Keep the graph and move details on White's scale.
export function whiteEvaluation(score, whiteToMove) {
  if (score.kind === 'mate') {
    const whiteWins = whiteToMove === (score.points === 1);
    const side = whiteWins ? 'White' : 'Black';
    return { pawns: whiteWins ? Infinity : -Infinity,
      text: score.value === 0 ? `${side} mates` : `${side} mate in ${Math.abs(score.value)}` };
  }
  const pawns = (whiteToMove ? score.value : -score.value) / 100;
  return { pawns, text: `${pawns > 0 ? '+' : ''}${pawns.toFixed(2)}` };
}

const width = 400, height = 94, inset = 7;
const x = (index, length) => inset + index * (width - 2 * inset) / Math.max(1, length - 1);
const y = pawns => height / 2 - Math.max(-5, Math.min(5, pawns)) * (height / 2 - inset) / 5;
const after = row => whiteEvaluation(row.after, row.move.color === 'b');

export function moveAtPoint(fraction, total, reviewed) {
  const index = Math.round((fraction * width - inset) * (total - 1) / (width - 2 * inset));
  return Math.max(0, Math.min(reviewed - 1, index));
}

export function plotGame(svg, rows, total) {
  const points = [], flags = document.createDocumentFragment();
  for (const [index, row] of rows.entries()) {
    const cx = x(index, total), cy = y(after(row).pawns);
    points.push(`${cx.toFixed(2)},${cy.toFixed(2)}`);
    if (row.grade !== 'Blunder' && row.grade !== 'Mistake') continue;
    const mark = document.createElementNS(svg.namespaceURI, 'path');
    mark.setAttribute('d', row.grade === 'Blunder' ? 'M0 -5 5 0 0 5 -5 0Z' : 'M-3.2 0a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0 -6.4 0');
    mark.setAttribute('transform', `translate(${cx} ${cy})`);
    mark.setAttribute('class', row.grade.toLowerCase());
    mark.dataset.index = index;
    const title = document.createElementNS(svg.namespaceURI, 'title');
    title.textContent = `${row.move.san} · ${row.grade}`;
    mark.append(title); flags.append(mark);
  }
  const line = `M${points.join(' L')}`;
  svg.querySelector('#graph-analyzed').setAttribute('width', rows.length === total ? width : x(rows.length - 1, total));
  svg.querySelector('#graph-area').setAttribute('d', `${line} V${height} H${inset} Z`);
  svg.querySelector('#graph-line').setAttribute('d', line);
  svg.querySelector('#graph-flags').replaceChildren(flags);
  svg.setAttribute('aria-valuemax', rows.length);
}

export function markSelection(svg, row, index, total, label) {
  const score = after(row), cx = x(index, total);
  const cursor = svg.querySelector('#graph-cursor'), dot = svg.querySelector('#graph-dot');
  cursor.setAttribute('x1', cx); cursor.setAttribute('x2', cx);
  dot.setAttribute('cx', cx); dot.setAttribute('cy', y(score.pawns));
  svg.setAttribute('aria-valuenow', index + 1);
  svg.setAttribute('aria-valuetext', `${label}, ${row.grade}, White evaluation ${score.text}`);
  return score.text;
}
