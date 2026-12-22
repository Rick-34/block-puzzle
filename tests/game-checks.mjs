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

  // 4. 全清及預估計分不變，達標後立即停止放置
  const issue = await page.evaluate(() => {
    const piece = {s:0,color:3};
    const old = {...newState(7), missions:true, lines:3, score:150};
    delete old.mission;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(old));
    if (!load() || state.mission!==1 || state.score!==150) return '舊版任務進度未保留';
    startGame(7,'',null);
    $('missionToggle').click();
    $('choices').children[0].click();
    if(state.mission!==0) return '選關失敗';
    state.lines=1;
    for(let c=0;c<7;c++) state.board[c]=1;
    for(let r=1;r<8;r++) state.board[r*8+7]=2;
    state.tray=[piece,piece,null];
    renderAll();
    showPreview(SHAPES[0],3,0,7);
    if (!$('combo').textContent.includes('+331') || state.score!==0) return '預估錯誤';
    clearPreview();
    const res=place(0,0,7);
    if(res.lines!==2 || res.gain!==331 || state.board.some(v=>v!==-1)) return '全清計分有誤';
    if(!res.over || !missionWon() || place(1,0,0)!==null) return '達標後仍可放置';
    animateResult(res);
    return null;
  });
  if (issue) { fail(issue); return; }
  await page.waitForSelector('#m-over.show.won',{timeout:4000});
  await page.reload();
  await page.waitForSelector('#m-over.show.won',{timeout:4000});
  await page.click('#btn-continue');
  const problem = await page.evaluate(() => {
    const piece={s:0,color:1};
    if(state.mission!==1 || state.over || state.score || state.lines || state.peak ||
       state.streak || state.board.some(v=>v!==-1) || best<331) return '下一任務未獨立開局';
    state.tray=[piece,piece,null];
    for(const i of [0,8]) state.board.fill(1,i,i+7);
    if(place(0,0,7).over || !place(1,1,7).over || !missionWon()) return '二連擊未過關';
    showOver();
    const seed=state.seed;
    $('btn-retry').click();
    if(state.over || state.seed!==seed || state.mission!==1 || state.score) return '同題重玩錯誤';
    $('missionToggle').click();
    $('choices').children[2].click();
    // 棋盤僅剩互不相鄰的單格，最後一手無法再放雙格木塊。
    const domino=SHAPES.findIndex(s=>s.cells.length===2);
    function lastMove(score){
      state.score=score;
      state.board=state.board.map((_,i)=>(Math.floor(i/8)+i%8)%2 ? 2 : -1);
      state.tray=[piece,{s:domino,color:1},null];
      place(0,0,0);
      showOver();
    }
    lastMove(499);
    if(!state.over || !missionWon() || $('btn-continue').hidden || !$('m-over').classList.contains('won')) return '第三關應可接續第四關';
    if(goals.length!==12) return '關卡數量錯誤';
    for(let i=3;i<goals.length;i++){
      $('btn-continue').click();
      if(state.mission!==i || state.score || state.lines || state.peak || state.over) return '新關卡未重設';
      if($('tray').getBoundingClientRect().bottom>innerHeight+1) return '任務進度擠出待放區';
      const targets=goals[i].targets, prev=goals[i-1].targets;
      if(targets.score<=prev.score || Object.keys(prev).some(k=>!(targets[k]>=prev[k]))) return '目標未逐關提升';
      Object.assign(state,targets);
      for(const key of Object.keys(targets)){
        state[key]--;
        if(missionWon()) return '未達全部條件就過關';
        state[key]++;
      }
      lastMove(targets.score-1);
      if(!missionWon() || !state.over || $('btn-continue').hidden!==(i===11)) return '過關流程錯誤';
    }
    if(!load() || state.mission!==11 || !missionWon()) return '末關存檔錯誤';
    $('btn-over-new').click();
    if($('choices').children.length!==12 || document.activeElement!==$('choices').lastElementChild) return '選關未定位末關';
    $('close-choices').click();
    if(!$('m-over').classList.contains('show'))return '取消選關未返回結算';
    $('btn-over-new').click();
    $('choices').children[0].click();
    lastMove(100);
    if(!state.over || missionWon() || $('over-title').textContent!=='沒有位置了')return '未達標應判定失敗';
    $('btn-over-new').click();
    $('classic').click();
    state.score=499;
    state.tray=[piece,piece,null];
    if(place(0,0,0).over || state.mission!==null) return '一般模式不應達標結束';
    $('missionToggle').click();
    $('choices').children[1].click();
    $('btn-confirm-no').click();
    if(state.score!==500 || state.mission!==null) return '取消切換損失進度';
    return null;
  });
  if(problem) fail(problem);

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
