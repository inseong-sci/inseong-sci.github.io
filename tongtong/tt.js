/* 통통 시험지 조판 — tongtong/render.py를 브라우저로 옮긴 것.
   문항 높이를 잰 뒤 2단에 차례로 채우고 A4 쪽으로 나눈다. 규칙(쪽 높이·압축 단계·배점)은 render.py와 같게 유지한다.
   render.py를 고치면 이 파일도 같이 고친다. */
(function () {
  'use strict';
  const NUM = '①②③④⑤';
  const MM = 96 / 25.4;                 // CSS px per mm
  const COL_CAP = 266.0;                // 2쪽 이후 한 단 높이(mm)
  const FIRST_CAP = 270.0;              // 1쪽 전체 높이(mm, 머리 포함)
  const SAFETY = 1.0;
  const LEVELS = [[1.0, 1.0], [0.7, 1.0], [0.5, 1.0], [0.5, 0.92], [0.5, 0.85]];   // (문항 간격 배율, 그림 크기 배율)
  const FS = [...new Set(LEVELS.map(l => l[1]))].sort((a, b) => b - a);
  const END = '<div class="end">＊ 확인 사항<br>○ 답안지의 해당란에 필요한 내용을 정확히 기입(표기)했는지 확인하시오.</div>';
  const SCORE_2028 = { '하': 1.5, '중': 2, '상': 2.5 };

  let FIGS = {};                         // 그림 이름 → data URL
  const fig = name => FIGS[name] || '';

  function tableHtml(t) {
    const cell = (c, tag) => {
      if (c && typeof c === 'object') {
        const a = (c.cs ? ` colspan="${c.cs}"` : '') + (c.rs ? ` rowspan="${c.rs}"` : '');
        return `<${tag}${a}>${c.t}</${tag}>`;
      }
      return `<${tag}>${c}</${tag}>`;
    };
    const h = (t.head || []).map(r => '<tr>' + r.map(c => cell(c, 'th')).join('') + '</tr>').join('');
    const b = t.rows.map(r => '<tr>' + r.map(c => cell(c, 'td')).join('') + '</tr>').join('');
    const w = t.w ? ` style="width:${t.w}"` : '';
    return `<table class="dt"${w}>${h}${b}</table>`;
  }

  // 배점(교사 확정 2026-12-09): 20문항 = 2027 수능(2점·3점, 3점 10개), 25문항 = 2028 수능(하 1.5 · 중 2 · 상 2.5)
  function scoreScheme(n, scheme) {
    if (scheme && scheme !== 'auto') return scheme;
    return ({ 20: '2027', 25: '2028' })[n] || '상3점';
  }
  function assignPoints(items, scheme) {
    scheme = scoreScheme(items.length, scheme);
    if (scheme === '2028') return items.map(q => SCORE_2028[q.level]);
    if (scheme === '2027') {
      const k = Math.max(0, Math.min(items.length, 50 - 2 * items.length));
      const rank = items.map((q, i) => i).sort((a, b) => ({ '상': 0, '중': 1, '하': 2 }[items[a].level] - { '상': 0, '중': 1, '하': 2 }[items[b].level]) || (b - a));
      const three = new Set(rank.slice(0, k));
      return items.map((q, i) => three.has(i) ? 3 : 2);
    }
    return items.map(q => q.level === '상' ? 3 : 2);
  }
  const ptsText = p => `${+p}점`;
  const sum = a => a.reduce((x, y) => x + y, 0);

  function scoreNote(points) {
    const marks = [...new Set(points.filter(p => p !== 2))].sort((a, b) => a - b);
    if (!marks.length) return '';
    const shown = marks.map(p => `[${ptsText(p)}]`).join('·');
    return `<div class="pnote">※ 문항에 따라 배점이 다릅니다. ${shown} 표시가 없는 문항은 2점입니다. (${points.length}문항, ${+sum(points).toFixed(2)}점 만점)</div>`;
  }

  function itemHtml(q, n, p, lv) {
    const ask = q.ask + (p === 2 ? '' : ` [${ptsText(p)}]`);
    const tag = lv ? `<span class="lv lv${'하중상'.indexOf(lv)}">${lv}</span>` : '';
    let s = `<div class="q"><div class="stem"><span class="num">${n}.</span>${tag} ${q.stem}</div>`;
    if (q.box && q.box.length) {
      const lines = q.box.map(l => l.startsWith('<b>') ? `<p class="h">${l}</p>` : `<p>${l}</p>`).join('');
      if (q.boxfig) s += `<div class="data"><div class="birdwrap"><div>${lines}</div><img src="${fig(q.boxfig)}"></div></div>`;
      else if (q.boxfig2) {
        const w = q.boxfigw ? ` style="width:calc(${q.boxfigw} * var(--fs, 1))"` : '';
        s += `<div class="data">${lines}<div class="tbl"><img src="${fig(q.boxfig2)}"${w}></div></div>`;
      } else s += `<div class="data">${lines}</div>`;
    }
    if (q.table && !q.table_after_fig) s += tableHtml(q.table);
    if (q.fig) s += `<div class="fig"><img src="${fig(q.fig)}" style="width:calc(${q.figw || '90%'} * var(--fs, 1))"></div>`;
    if (q.table && q.table_after_fig) s += tableHtml(q.table);
    if (q.stem2) s += `<div class="stem2">${q.stem2}</div>`;
    s += `<div class="ask">${ask}</div>`;
    s += '<div class="bogi"><div class="lab"><span>&lt; 보 기 &gt;</span></div>';
    s += q.bogi.map((b, i) => `<p${b.includes('frac') ? ' class=tall' : ''}>${'ㄱㄴㄷ'[i]}. ${b}</p>`).join('') + '</div>';
    s += '<table class="ch"><tr>' + q.ch.map((c, i) => `<td>${NUM[i]} ${c}</td>`).join('') + '</tr></table></div>';
    return s;
  }

  function explHtml(q, n, p) {
    const ng = q.ng ? `<p><span class="k">[오답 피하기]</span> ${q.ng}</p>` : '';
    const up = (q.upper || []).map(u => `<div class="up"><span class="k">[더 빠른 풀이 · ${u.subj}]</span> ${u.bogi ? u.bogi + '. ' : ''}${u.text}</div>`).join('');
    return `<div class="ex"><h3>${n}. ${q.title}<span class="ans">정답 ${NUM[q.ans - 1]}</span></h3>` +
      `<div class="meta">${q.subject} · 난이도 ${q.level}${p ? ' · 배점 ' + ptsText(p) : ''} · 원 출처: ${q.source} · ${q.stds}</div>` +
      `<p><span class="k">[정답 맞히기]</span> ${q.ok}</p>${ng}${up}</div>`;
  }

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function head(year, sub, opt) {
    opt = Object.assign({ title: '과학탐구 영역<small>(통합과학)</small>', gyo: true, idrow: true, note: '' }, opt || {});
    let h = `<div class="head"><div class="sub">${esc(year)} <b>통통</b> ${esc(sub)}</div><div class="pno">1</div>`;
    h += `<div class="row2"><div class="title">${opt.title}</div></div>`;
    if (opt.gyo) h += '<div class="gyo">제 4 교시</div>';
    h += '</div>';
    if (opt.idrow) {
      const cells = '<td class="cell"></td>'.repeat(8);
      h += '<div class="idrow"><table><tr><td>성명</td><td class="blank"></td></tr></table>' +
        `<table><tr><td>수험 번호</td>${cells}</tr></table>` +
        '<table><tr><td>제 [&nbsp;&nbsp;&nbsp;] 선택</td></tr></table></div>';
    }
    return h + opt.note + '<div class="rule"></div>';
  }

  function questionBlocks(items, points, showLevel) {
    return items.map((q, i) => itemHtml(q, i + 1, points[i], showLevel ? q.level : null)).concat([END]);
  }
  function explBlocks(items, points) {
    return items.map((q, i) => explHtml(q, i + 1, points[i]));
  }
  function ansGrid(items, points) {
    let rows = '';
    for (let i = 0; i < items.length; i += 5) {
      rows += '<tr>' + items.slice(i, i + 5).map((q, j) => {
        const n = i + j + 1;
        return `<td class="h">${String(n).padStart(2, '0')}</td><td>${NUM[q.ans - 1]}<span class="pt">${ptsText(points[n - 1])} · ${q.level}</span></td>`;
      }).join('') + '</tr>';
    }
    return `<table class="ansgrid">${rows}</table>`;
  }

  // ---------- 재기·채우기 ----------
  async function ready(doc) {
    const faces = ['400 12px "TT Serif"', '700 12px "TT Serif"', '400 12px "TT Sans"', '500 12px "TT Sans"', '700 12px "TT Sans"', '900 12px "TT Sans"'];
    try { await Promise.all(faces.map(f => doc.fonts.load(f, '가A1'))); } catch (e) { /* 글꼴이 없으면 기본 글꼴로 */ }
    await Promise.all([...doc.images].map(img => img.decode ? img.decode().catch(() => null) : null));
    await doc.fonts.ready;
  }

  /** 재기용 문서(doc)에 블록을 넣고 높이(mm)를 잰다. 반환: {headMm, heights: {fs: [..]}, margins: [[위, 아래], ..]} */
  async function measure(doc, blocks, headHtml) {
    const box = doc.body;
    box.innerHTML = '<div id="measure"><div class="head-box" id="hb">' + headHtml + '</div>' +
      blocks.map((b, i) => `<div class="box" id="b${i}">${b}</div>`).join('') + '</div>';
    await ready(doc);
    const m = doc.getElementById('measure');
    const heights = {}; let margins = [];
    for (const fs of FS) {
      m.style.setProperty('--fs', fs);
      const out = blocks.map((b, i) => {
        const el = doc.getElementById('b' + i).firstElementChild;
        const cs = doc.defaultView.getComputedStyle(el);
        return [el.getBoundingClientRect().height, parseFloat(cs.marginTop), parseFloat(cs.marginBottom)];
      });
      heights[fs] = out.map(o => o[0] / MM);
      margins = out.map(o => [o[1] / MM, o[2] / MM]);
    }
    const headMm = doc.getElementById('hb').getBoundingClientRect().height / MM;
    box.innerHTML = '';
    return { headMm, heights, margins };
  }

  function colHeight(ix, lvl, heights, margins) {
    const [gs, fs] = LEVELS[lvl];
    let h = margins[ix[0]][0] * gs + sum(ix.map(i => heights[fs][i]));
    for (let k = 0; k + 1 < ix.length; k++) h += Math.max(margins[ix[k]][1], margins[ix[k + 1]][0]) * gs;
    return h;
  }

  /** 블록을 차례로 단에 채운다. 반환: [[[왼쪽 블록들, 압축 단계], [오른쪽 블록들, 압축 단계]], ...] */
  function pack(heights, margins, firstCap, keepLast) {
    const cap = ci => (ci < 2 ? firstCap : COL_CAP) - SAFETY;
    const fit = (ix, ci) => { for (let l = 0; l < LEVELS.length; l++) if (colHeight(ix, l, heights, margins) <= cap(ci)) return l; return null; };
    const cols = []; let cur = [], lvl = 0, ci = 0;
    for (let i = 0; i < margins.length; i++) {
      let l = fit(cur.concat([i]), ci);
      if (l === null && cur.length) { cols.push([cur, lvl]); cur = []; ci += 1; l = fit([i], ci); }
      if (l === null) l = LEVELS.length - 1;
      cur = cur.concat([i]); lvl = l;
    }
    cols.push([cur, lvl]);
    if (keepLast && cols.length >= 2 && cols.length % 2 === 1 && cols[cols.length - 1][0].length === 1 && cols[cols.length - 2][0].length >= 2) {
      const n = cols.length;
      let prev = cols[n - 2][0], last = cols[n - 1][0];
      last = prev.slice(-1).concat(last); prev = prev.slice(0, -1);
      cols[n - 2] = [prev, fit(prev, n - 2) || 0];
      const l = fit(last, n - 1);
      cols[n - 1] = [last, l === null ? LEVELS.length - 1 : l];
    }
    if (cols.length % 2) cols.push([[], 0]);
    const pages = [];
    for (let k = 0; k < cols.length; k += 2) pages.push([cols[k], cols[k + 1]]);
    return pages;
  }

  /** 쪽 수·빈칸 점수(작을수록 좋음): [쪽 수, 빈칸 제곱합, 압축 합] */
  function packScore(pages, heights, margins, firstCap) {
    const cols = pages.flat();
    let waste = 0;
    cols.slice(0, -2).forEach(([ix, lvl], ci) => {
      if (!ix.length) return;
      const cap = (ci < 2 ? firstCap : COL_CAP) - SAFETY;
      waste += (cap - colHeight(ix, lvl, heights, margins)) ** 2;
    });
    return [pages.length, waste, sum(cols.map(c => c[1]))];
  }

  function sheets(pages, blocks, headHtml) {
    const N = pages.length;
    return pages.map(([L, R], p) => {
      const no = p + 1;
      let hd = '';
      if (p > 0) hd = no % 2 === 0
        ? `<div class="hd"><span class="pn">${no}  (통합과학)</span><span class="c">과학탐구 영역</span><span class="badge">통통</span></div>`
        : `<div class="hd"><span class="badge">통통</span><span class="c">과학탐구 영역</span><span class="pn">통합과학   ${no}</span></div>`;
      const col = (side, [ix, lvl]) => {
        const [gs, fs] = LEVELS[lvl];
        return `<div class="col ${side}" style="--gs:${gs};--fs:${fs}">` + ix.map(i => blocks[i]).join('') + '</div>';
      };
      return `<div class="${p === 0 ? 'sheet first' : 'sheet'}" data-page="${no}">${hd}${p === 0 ? headHtml : ''}<div class="page">` +
        `${col('l', L)}${col('r', R)}</div><div class="tab">통<br>합<br>과<br>학</div><div class="ft"><span>${no} / ${N}</span></div><span class="kjy">[KJY]</span></div>`;
    }).join('');
  }

  /** 블록이 몇 쪽에 들어갔는지: 블록 번호 → 쪽 번호(1부터) */
  function pageOf(pages) {
    const out = {};
    pages.forEach(([L, R], p) => { L[0].concat(R[0]).forEach(i => { out[i] = p + 1; }); });
    return out;
  }

  window.TT = {
    NUM, LEVELS, FIRST_CAP, COL_CAP, END,
    setFigs: f => { FIGS = f || {}; },
    scoreScheme, assignPoints, ptsText, scoreNote, itemHtml, explHtml, head, questionBlocks, explBlocks, ansGrid,
    measure, pack, packScore, colHeight, sheets, pageOf, ready,
  };
})();
