/* 통통 문항 고르기·순서 정하기(make_set.py · packsearch.py의 규칙을 브라우저로 옮김).
   - 영역별 문항 수는 정확히 맞추고, 난이도 수·정답 고르기·교과 고르기는 최대한 맞춘다.
   - 같은 원문항(조각의 원 출처 포함)·같은 성취기준+난이도가 한 세트에 두 번 나오지 않게 한다.
   - 킬러(killer: true, '상' 안의 최고난도)는 회차마다 3개를 먼저 넣고, ↻로 바꿀 때도 킬러는 킬러끼리 바꾼다.
   - 순서: 하 → 중 → 상 → 킬러(상의 뒤쪽 번호), 같은 교과·같은 정답이 연달아 나오지 않게. 그중 쪽 수·빈칸이 가장 적은 순서. */
(function () {
  'use strict';
  const AREAS = ['과학의 기초', '물질과 규칙성', '시스템과 상호작용', '변화와 다양성', '환경과 에너지', '과학과 미래 사회'];
  const SHORT = { '과학의 기초': '기초', '물질과 규칙성': '물질', '시스템과 상호작용': '시스템', '변화와 다양성': '변화', '환경과 에너지': '환경', '과학과 미래 사회': '미래' };
  const SUBJ = ['물리', '화학', '생명', '지구'];
  // 형식별 기본값(교사 확정): 25문항 = 2028 수능형, 20문항 = 2027 수능형
  const FORMATS = {
    25: { area: [2, 5, 6, 5, 5, 2], level: { '하': 8, '중': 9, '상': 8 }, killer: 3, label: '2028 수능형 · 1.5·2·2.5점' },
    20: { area: [2, 4, 4, 4, 4, 2], level: { '하': 4, '중': 10, '상': 6 }, killer: 3, label: '2027 수능형 · 2점·3점' },
  };

  function rng(seed) {                     // 작은 난수 생성기(같은 seed면 같은 결과)
    let s = (seed >>> 0) || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  const KILLER = 3;                       // 회차마다 넣는 킬러 수(교사 확정, 2026-12-16)

  /** 세트 점수(작을수록 좋음) */
  function cost(sel, need, opt) {
    const n = sel.length;
    let c = 0;
    const lv = { '하': 0, '중': 0, '상': 0 }, ans = [0, 0, 0, 0, 0], sj = {}, org = {}, sl = {};
    for (const q of sel) {
      lv[q.level]++; ans[q.ans - 1]++; sj[q.subject] = (sj[q.subject] || 0) + 1;
      for (const o of q.origins) org[o] = (org[o] || 0) + 1;
      const k = q.std + q.level; sl[k] = (sl[k] || 0) + 1;
      if (opt.avoidUsed) c += 3 * (opt.usage[q.id] || 0);
      if (opt.preferNew && q.isNew) c -= 2;
      c += opt.jitter[q.id] || 0;
    }
    for (const k in need.level) c += 30 * Math.abs(lv[k] - need.level[k]);
    if (need.killer != null) c += 40 * Math.abs(sel.filter(q => q.killer).length - need.killer);
    for (const v of Object.values(org)) if (v > 1) c += 60 * (v - 1);
    for (const v of Object.values(sl)) if (v > 1) c += 15 * (v - 1);
    for (const v of ans) c += 4 * (v - n / 5) ** 2;
    for (const s of SUBJ) c += 2 * ((sj[s] || 0) - n / 4) ** 2;
    return c;
  }

  /**
   * 문항 고르기. pool: 쓸 수 있는 문항, areaNeed: [영역별 수 6개], levelNeed: {하,중,상},
   * opt: {avoidUsed, preferNew, usage: {id: 횟수}, seed, keep: [그대로 둘 문항], fixedArea, killer: 킬러 수(기본 3)}
   * 반환: {items, short: [{area, need, have}], killer: 넣은 킬러 수}
   */
  function choose(pool, areaNeed, levelNeed, opt) {
    const r = rng(opt.seed || Date.now());
    const jitter = {}; pool.forEach(q => { jitter[q.id] = r() * 6; });   // 뽑을 때마다 다른 세트가 나오게
    const o = Object.assign({ usage: {} }, opt, { jitter });
    const byArea = AREAS.map(a => shuffle(pool.filter(q => q.area === a), r));
    const short = [];
    // 킬러 먼저: 영역이 겹치지 않게(모자라면 겹쳐도) 원하는 수만큼 고른다
    const want = opt.killer != null ? opt.killer : KILLER;
    const kil = [], kOrg = new Set(), kCnt = AREAS.map(() => 0);
    for (const pass of [1, Infinity]) {
      for (const q of shuffle(pool.filter(x => x.killer), r)) {
        if (kil.length >= want) break;
        const ai = AREAS.indexOf(q.area);
        if (kil.includes(q) || kCnt[ai] >= Math.min(pass, areaNeed[ai]) || (q.origins || []).some(x => kOrg.has(x))) continue;
        kil.push(q); kCnt[ai]++; (q.origins || []).forEach(x => kOrg.add(x));
      }
    }
    let sel = [];
    AREAS.forEach((a, i) => {
      const need = areaNeed[i];
      if (byArea[i].length < need) short.push({ area: a, need, have: byArea[i].length });
      const mine = kil.filter(q => q.area === a);
      sel = sel.concat(mine, byArea[i].filter(q => !q.killer).slice(0, need - mine.length));
    });
    const need = { level: levelNeed, killer: kil.length };
    // 국소 탐색: 같은 영역 안에서 한 문항씩 바꿔 본다(킬러는 킬러끼리, 아닌 문항은 아닌 문항끼리)
    let cur = cost(sel, need, o), best = sel.slice(), bestC = cur;
    const steps = 6000;
    for (let t = 0; t < steps; t++) {
      const i = Math.floor(r() * sel.length);
      const a = sel[i].area, k = !!sel[i].killer;
      const cand = byArea[AREAS.indexOf(a)].filter(q => !sel.includes(q) && !!q.killer === k);
      if (!cand.length) continue;
      const q = cand[Math.floor(r() * cand.length)];
      const next = sel.slice(); next[i] = q;
      const c = cost(next, need, o);
      const temp = 8 * (1 - t / steps) + 0.05;
      if (c <= cur || r() < Math.exp((cur - c) / temp)) {
        sel = next; cur = c;
        if (c < bestC) { best = next.slice(); bestC = c; }
      }
    }
    return { items: best, short, cost: bestC, killer: kil.length };
  }

  /** 한 문항만 다시 뽑기: 같은 영역에서 나머지와 가장 잘 어울리는 후보 몇 개 중 하나(킬러는 킬러끼리) */
  function replaceOne(pool, items, idx, levelNeed, opt) {
    const r = rng(opt.seed || Date.now());
    const jitter = {}; pool.forEach(q => { jitter[q.id] = r() * 6; });
    const o = Object.assign({ usage: {} }, opt, { jitter });
    const old = items[idx];
    const cand = pool.filter(q => q.area === old.area && !items.includes(q) && !!q.killer === !!old.killer);
    if (!cand.length) return null;
    const scored = cand.map(q => { const s = items.slice(); s[idx] = q; return [cost(s, { level: levelNeed }, o), q]; }).sort((a, b) => a[0] - b[0]);
    const top = scored.slice(0, Math.min(4, scored.length));
    return top[Math.floor(r() * top.length)][1];
  }

  /** 하→중→상→킬러, 교과·정답이 연달아 나오지 않는 무작위 순서 하나(못 찾으면 null) */
  const GROUPS = [q => q.level === '하', q => q.level === '중', q => q.level === '상' && !q.killer, q => q.level === '상' && q.killer];
  function randomOrder(items, r, tries) {
    const groups = GROUPS.map(f => items.filter(f));
    const bad = (a, b) => a && (a.subject === b.subject || a.ans === b.ans);
    for (let t = 0; t < (tries || 300); t++) {
      const seq = [];
      let fail = false;
      for (const g0 of groups) {
        const g = shuffle(g0.slice(), r);
        while (g.length) {
          const prev = seq[seq.length - 1];
          const ok = g.filter(q => !bad(prev, q));
          if (!ok.length) { fail = true; break; }
          const q = ok[Math.floor(r() * ok.length)];
          seq.push(q); g.splice(g.indexOf(q), 1);
        }
        if (fail) break;
      }
      if (!fail) return seq;
    }
    return null;
  }

  /** 연달아 나오기를 덜 따지는 순서(조건을 다 지키는 순서가 없을 때): 교과만 안 이어지게 */
  function fallbackOrder(items) {
    const out = [];
    for (const f of GROUPS) {
      const by = {}; SUBJ.forEach(s => { by[s] = items.filter(q => f(q) && q.subject === s); });
      let last = out.length ? out[out.length - 1].subject : null;
      while (SUBJ.some(s => by[s].length)) {
        const s = SUBJ.filter(x => by[x].length).sort((a, b) => ((a === last) - (b === last)) || (by[b].length - by[a].length))[0];
        out.push(by[s].shift()); last = s;
      }
    }
    return out;
  }

  /**
   * 쪽 수가 가장 적은 순서 찾기. sim(order) → [쪽 수, 빈칸, 압축] (작을수록 좋음).
   */
  function bestOrder(items, sim, opt) {
    const r = rng((opt && opt.seed) || Date.now());
    let best = null;
    const tries = (opt && opt.tries) || 1500;
    for (let t = 0; t < tries; t++) {
      const s = randomOrder(items, r, 40);
      if (!s) continue;
      const k = sim(s);
      if (!best || k[0] < best.k[0] || (k[0] === best.k[0] && (k[1] < best.k[1] || (k[1] === best.k[1] && k[2] < best.k[2])))) best = { k, s };
    }
    return best ? best.s : fallbackOrder(items);
  }

  window.PICK = { AREAS, SHORT, SUBJ, FORMATS, KILLER, choose, replaceOne, bestOrder, rng };
})();
