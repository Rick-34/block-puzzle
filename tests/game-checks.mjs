// 遊戲專屬檢查：由 tests/smoke.mjs 在每個尺寸呼叫
export default async function gameChecks({ page, vp, fail }) {
  // 1. 題號一致：同一組題號的木塊順序固定（防止違反 AGENTS.md 原則 8）
  const seq = await page.evaluate(() => JSON.stringify([0, 1, 2].map(i => dealRound(482913, i))));
  const EXPECTED = '[[{"s":1,"color":4},{"s":2,"color":3},{"s":10,"color":0}],[{"s":6,"color":2},{"s":22,"color":0},{"s":35,"color":1}],[{"s":6,"color":2},{"s":27,"color":5},{"s":10,"color":0}]]';
  if (seq !== EXPECTED) fail('題號 B-482913 的木塊順序改變了（違反 AGENTS.md 原則 8）');

  // 2. 盤面與三個木塊都有畫出來
  const counts = await page.evaluate(() => ({
    cells: document.querySelectorAll('#board .cell').length,
    pieces: document.querySelectorAll('#tray .piece').length
  }));
  if (counts.cells !== 64) fail(`盤面格數應為 64，實際 ${counts.cells}`);
  if (counts.pieces !== 3) fail(`待放木塊應為 3 個，實際 ${counts.pieces}`);

  // 3. 盤面與待放區完整在畫面內（各尺寸都能操作）
  const box = await page.evaluate(() => {
    const b = document.getElementById('board').getBoundingClientRect();
    const t = document.getElementById('tray').getBoundingClientRect();
    return { bl: b.left, br: b.right, tb: t.bottom, w: innerWidth, h: innerHeight };
  });
  if (box.bl < 0 || box.br > box.w) fail('木盤超出畫面寬度');
  if (box.tb > box.h + 1) fail(`待放木塊超出畫面高度（${Math.round(box.tb)} > ${box.h}）`);

  // 4. 規則：同時填滿一列一行 → 消 2 條、全清加 300
  const r = await page.evaluate(() => {
    state = newState(7);
    for (let c = 0; c < 7; c++) state.board[c] = 1;
    for (let r = 1; r < 8; r++) state.board[r * 8 + 7] = 2;
    state.tray = [{ s: 0, color: 3 }, { s: 0, color: 3 }, null];
    $('missionToggle').click();
    showPreview(SHAPES[0],3,0,7);
    const preview = $('combo').textContent.includes('+331') && state.score===0;
    clearPreview();
    const res = place(0, 0, 7);
    if (!preview || !state.missions || missionIndex()!==0) return {};
    state.lines=3; state.peak=2; state.score=500;
    if (missionIndex()!==3) return {};
    return { lines: res.lines, gain: res.gain, empty: state.board.every(v => v === -1) };
  });
  if (r.lines !== 2 || r.gain !== 331 || !r.empty) fail(`消除計分錯誤：${JSON.stringify(r)}`);

  // 5. 實際拖放（滑鼠／觸控皆用 pointer 事件）
  const ok = await page.evaluate(() => { startGame(1234); return state.tray.every(Boolean); });
  if (!ok) { fail('新局沒有發出三個木塊'); return; }
  const pos = await page.evaluate(() => {
    const p = state.tray[0], s = SHAPES[p.s], m = metrics();
    const sl = document.querySelector('[data-slot="0"]').getBoundingClientRect();
    return { sx: sl.left + sl.width / 2, sy: sl.top + sl.height / 2,
      tx: m.left + (s.w * m.pitch - m.gap) / 2, ty: m.top + (s.h * m.pitch - m.gap) / 2, n: s.cells.length };
  });
  if (vp.touch) return; // 觸控拖放在桌機版已用滑鼠驗證同一套 pointer 流程
  await page.mouse.move(pos.sx, pos.sy);
  await page.mouse.down();
  await page.mouse.move(pos.tx, pos.ty, { steps: 6 });
  await page.mouse.up();
  const filled = await page.evaluate(() => state.board.filter(v => v >= 0).length);
  if (filled !== pos.n) fail(`拖放後盤面應有 ${pos.n} 格，實際 ${filled}`);
}
