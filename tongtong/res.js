/* 통통 — 학생 답안 결과 화면(2026-12-14): 회차 결과 · 학생별 기록 · 영역 통계 · 학생 명단.
   학생 이름·점수는 교사 코드 + 결과 코드(담당 선생님만)로 데이터 창구에서 받는다. 이 브라우저에는 결과 코드만 기억한다.
   app.js가 window.TTAPP(api·st·toast·busy·dialog)을 먼저 만든다. */
(function () {
  'use strict';
  // 시연 화면(demo.html·demo-answer.html, web/demo.js)에서는 기억 칸을 메모리로 바꿔 진짜 화면의 기억과 섞이지 않게 한다
  const localStorage = window.DEMO ? window.DEMO.store : window.localStorage;
  const $ = s => document.querySelector(s);
  const NUM = '①②③④⑤';
  const AREAS = PICK.AREAS, SHORT = PICK.SHORT;
  const RAMP = ['#ffffff', '#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'];   // 진할수록 많이 틀림
  const SER = '#257de0', GRID = '#e7e7e7', BASE = '#c2c2c2', SUB = '#5d6675';
  const T = () => window.TTAPP;
  const IC = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = x => String(+(+x).toFixed(1));
  // 회차 이름: 선생님이 회차를 열 때 넣은 이름(비우면 '7회차 수업'). 화면에는 번호 대신 이 이름을 쓴다(2026-12-15 선생님 요청)
  const rn = r => r.name || `${r.no}회차`;
  const axisLab = r => { const s = rn(r); return s === `${r.no}회차 ${r.kind}` ? `${r.no}회차` : s; };
  const textW = s => [...String(s)].reduce((w, c) => w + (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3\u4e00-\u9fff]/.test(c) ? 11 : 6.5), 0);
  const clip = (s, maxW) => { s = String(s); if (textW(s) <= maxW) return s; let o = ''; for (const c of s) { if (textW(o + c + '…') > maxW) break; o += c; } return o + '…'; };
  const md = d => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d || ''); return m ? `${+m[2]}월 ${+m[3]}일` : (d || ''); };
  const mdS = d => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d || ''); return m ? `${+m[2]}/${+m[3]}` : (d || ''); };
  const WD = '일월화수목금토';
  const wd = d => WD[new Date(d + 'T00:00:00').getDay()] || '';
  const kindTag = k => `<span class="ktag${k === '수업' ? '' : ' m'}">${esc(k)}</span>`;
  const iso = t => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  const stampNow = () => { const d = new Date(); return `${iso(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  function monday(d) { const t = new Date(d + 'T00:00:00'); t.setDate(t.getDate() - ((t.getDay() + 6) % 7)); return iso(t); }

  const R = {
    data: null, view: 'result', ban: +localStorage.getItem('tt_ban') || 0, round: 0, sno: 0,
    grp: { s: { mode: 'n', n: 4 }, a: { mode: 'month', n: 4, pick: -1 } },
  };
  const rc = () => localStorage.getItem('tt_rc') || '';

  // ---------- 불러오기 ----------
  async function load() {
    const { api, st, busy, toast } = T();
    busy('학생 답안 결과를 불러오는 중…');
    try {
      const r = await api({ a: 'results', code: st.code, rc: rc() });
      if (!r.ok) {
        if (r.error === 'rc') { localStorage.removeItem('tt_rc'); gate('결과 코드가 맞지 않습니다.'); return; }
        throw new Error(r.error || '');
      }
      R.data = r;
      if (!r.bans.includes(R.ban)) R.ban = r.bans[0] || 0;
      render();
    } catch (e) { toast('결과를 불러오지 못했습니다: ' + e.message, 6000); gate(); }
    finally { busy(false); }
  }

  function gate(msg) {
    $('#rv').innerHTML = `<div class="card gate"><h2>결과 코드</h2>
      <p class="muted">학생 이름과 점수를 보는 화면이라, 담당 선생님만 아는 <b>결과 코드</b>가 한 번 더 필요합니다. 코드는 구글 시트 '통통 모의고사 (자료)'의 '설정' 탭에 있습니다.</p>
      <form id="rc-form"><label>결과 코드<input id="rc-in" autocomplete="off" required></label><div class="msg">${esc(msg || '')}</div>
      <button class="btn pri big" type="submit">들어가기</button></form></div>`;
    $('#rc-in').focus();
  }

  function show(view) {
    R.view = view;
    if (!rc()) return gate();
    if (!R.data) return load();
    render();
  }

  // ---------- 이 반의 자료 ----------
  function cls() {
    const d = R.data, ban = R.ban;
    const subj = T().st.subj === 'soc' ? '통합사회' : '통합과학';   // 과목 안에서는 그 과목 회차만(과목 없는 옛 회차 = 통합과학)
    const rounds = d.rounds.filter(r => (r.subject || '통합과학') === subj && r.bans.includes(ban)).sort((a, b) => a.no - b.no);
    const ans = {};
    d.answers.filter(a => a.ban === ban).forEach(a => { (ans[a.round] = ans[a.round] || {})[a.no] = a; });
    const students = d.students.filter(s => s.ban === ban).map(s => Object.assign({}, s));
    const known = new Set(students.map(s => s.no));
    d.answers.filter(a => a.ban === ban && !known.has(a.no)).forEach(a => { known.add(a.no); students.push({ ban, no: a.no, name: a.name, gone: true }); });
    students.sort((a, b) => a.no - b.no);
    return { rounds, ans, students, memos: d.memos.filter(m => m.ban === ban) };
  }
  // 한 학생(sno)이 회차 묶음(rs)에서 영역 a를 맞힌 비율. 낸 답안이 없으면 null
  function rate(x, sno, rs, a) {
    let c = 0, t = 0;
    rs.forEach(r => {
      const list = sno == null ? Object.values(x.ans[r.no] || {}) : [(x.ans[r.no] || {})[sno]].filter(Boolean);
      list.forEach(an => { for (let i = 0; i < r.n; i++) if (r.areas[i] === AREAS[a]) { t++; if (an.ch[i] === r.ans[i]) c++; } });
    });
    return t ? Math.round(100 * c / t) : null;
  }
  function groups(rounds, g) {
    const out = [];
    if (g.mode === 'n') for (let i = 0; i < rounds.length; i += g.n) out.push(rounds.slice(i, i + g.n));
    else {
      const key = g.mode === 'week' ? r => monday(r.date) : r => r.date.slice(0, 7);
      rounds.forEach(r => { const l = out[out.length - 1]; if (l && key(l[0]) === key(r)) l.push(r); else out.push([r]); });
    }
    return out.map(rs => {
      const a = rs[0], b = rs[rs.length - 1];
      let lab;
      if (g.mode === 'n') lab = a.no === b.no ? clip(rn(a), 120) : `${clip(rn(a), 70)} ~ ${clip(rn(b), 70)}`;
      else if (g.mode === 'week') { const m = new Date(monday(a.date) + 'T00:00:00'), f = new Date(m); f.setDate(m.getDate() + 4); lab = `${m.getMonth() + 1}/${m.getDate()}~${f.getMonth() === m.getMonth() ? f.getDate() : (f.getMonth() + 1) + '/' + f.getDate()} 주`; }
      else lab = `${+a.date.slice(5, 7)}월`;
      const sub = `${rs.length}회 · ` + (g.mode === 'n' ? mdS(a.date) + (rs.length > 1 ? '~' + mdS(b.date) : '') : clip(rn(a), 70) + (rs.length > 1 ? ' ~ ' + clip(rn(b), 70) : ''));
      return { rs, lab, sub };
    });
  }
  function heat(v) {
    if (v == null) return ['#f3f1ec', SUB];
    const k = v >= 90 ? 0 : v >= 80 ? 1 : v >= 70 ? 2 : v >= 60 ? 3 : v >= 50 ? 4 : v >= 40 ? 5 : v >= 30 ? 6 : 7;
    return [RAMP[k], k >= 4 ? '#fff' : '#1b1f27'];
  }
  const cell = (v, tip, mark) => { const [bg, fg] = heat(v); return `<td class="hc" style="background:${bg};color:${fg}" data-tip="${esc((v == null ? '푼 문항 없음' : v + '%') + ' · ' + tip)}">${v == null ? '–' : v + '%'}${mark ? ' ▼' : ''}</td>`; };
  const weakest = v => { let w = -1; v.forEach((x, a) => { if (x != null && (w < 0 || x < v[w])) w = a; }); return w; };
  const legend = () => '<div class="lg">정답률: ' + [['90 이상', 0], ['80', 1], ['70', 2], ['60', 3], ['50', 4], ['40', 5], ['30', 6], ['30 미만', 7]]
    .map(([t, k]) => `<span><i style="background:${RAMP[k]}"></i>${t}</span>`).join('') + '<span>· 진할수록 많이 틀린 곳</span></div>';
  function grpHtml(id) {
    const g = R.grp[id], c = m => (g.mode === m ? ' checked' : '');
    return `<div class="grp" data-g="${id}"><b>묶기</b><label><input type="radio" name="g-${id}" value="n"${c('n')}><input type="number" class="gn" min="1" max="60" value="${g.n}">회차마다</label>` +
      `<label><input type="radio" name="g-${id}" value="week"${c('week')}>1주마다</label><label><input type="radio" name="g-${id}" value="month"${c('month')}>1달마다</label></div>`;
  }

  // ---------- 그래프 ----------
  function lineChart(pts, W, H, ymax) {
    const L = 34, Rr = 46, Tp = 12, B = 26, iw = W - L - Rr, ih = H - Tp - B, n = pts.length;
    const X = i => L + (n > 1 ? iw * i / (n - 1) : iw / 2), Y = v => Tp + ih * (1 - v / ymax);
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="회차별 점수 그래프">`;
    for (let t = 0; t <= ymax; t += 10) s += `<line x1="${L}" x2="${L + iw}" y1="${Y(t)}" y2="${Y(t)}" stroke="${t ? GRID : BASE}"/><text x="${L - 6}" y="${Y(t) + 4}" text-anchor="end" class="tk">${t}</text>`;
    // 가로축 = 회차 이름. 글자가 겹치지 않게 마지막 회차부터 거꾸로 건너뛰며 적는다
    const labs = pts.map(p => clip(p.lab, 96)), lw = Math.max(...labs.map(textW)) + 12;
    const step = Math.max(1, Math.ceil(lw / (n > 1 ? iw / (n - 1) : iw)));
    for (let i = n - 1; i >= 0; i -= step) { const w = textW(labs[i]) / 2, cx = Math.min(W - w, Math.max(w, X(i))); s += `<text x="${cx}" y="${H - 8}" text-anchor="middle" class="tk">${esc(labs[i])}</text>`; }
    const seg = pts.map((p, i) => (p.v == null ? null : X(i) + ',' + Y(p.v))).filter(Boolean);
    s += `<polyline fill="none" stroke="${SER}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${seg.join(' ')}"/>`;
    let last = -1;
    pts.forEach((p, i) => {
      if (p.v == null) { s += `<text x="${X(i)}" y="${Y(0) - 6}" text-anchor="middle" class="tk">–</text><circle cx="${X(i)}" cy="${Y(0) - 10}" r="12" fill="transparent" data-tip="${esc(p.tip)}"/>`; return; }
      last = i;
      s += `<circle cx="${X(i)}" cy="${Y(p.v)}" r="6" fill="#fff"/><circle cx="${X(i)}" cy="${Y(p.v)}" r="4.5" fill="${p.filled ? SER : '#fff'}" stroke="${SER}" stroke-width="2"/>` +
        `<circle cx="${X(i)}" cy="${Y(p.v)}" r="13" fill="transparent" data-tip="${esc(p.tip)}" tabindex="0"/>`;
    });
    // 점마다 점수(2026-12-15 선생님 요청). 점 위에 적고, 위가 좁거나 옆 글자와 겹치면 아래에, 둘 다 겹치면 건너뛴다.
    // 최근 회차부터 자리를 잡는다(최근 점수가 늘 보이게). 미제출 '–' 자리도 피한다.
    const boxes = [], hit = b => boxes.some(o => b.x1 < o.x2 + 2 && o.x1 < b.x2 + 2 && b.y1 < o.y2 + 1 && o.y1 < b.y2 + 1);
    pts.forEach((p, i) => { if (p.v == null) boxes.push({ x1: X(i) - 5, x2: X(i) + 5, y1: Y(0) - 16, y2: Y(0) - 2 }); });
    for (let i = n - 1; i >= 0; i--) {
      if (pts[i].v == null) continue;
      const v = fmt(pts[i].v), y = Y(pts[i].v), w = v.length * 7.4 + 2;
      const cx = Math.min(W - w / 2, Math.max(L - 2 + w / 2, X(i)));
      const up = y - 10, down = y + 21;
      const tries = (up - 12 < 0 ? [down, up] : [up, down]).filter(ty => ty <= Tp + ih - 3 || ty === up);
      for (const ty of tries) {
        const b = { x1: cx - w / 2, x2: cx + w / 2, y1: ty - 12, y2: ty + 2 };
        if (hit(b)) continue;
        boxes.push(b);
        s += `<text x="${cx}" y="${ty}" text-anchor="middle" class="${i === last ? 'vl' : 'pv'}">${v}</text>`;
        break;
      }
    }
    return s + '</svg>';
  }
  const tile = (l, v, s) => `<div class="tile"><div class="tl">${l}</div><div class="tv">${v}</div><div class="ts">${s || ''}</div></div>`;

  // ---------- 그리기 ----------
  function topBar(extra) {
    const bans = R.data.bans;
    return `<div class="rbar"><select class="sel" id="r-ban">${bans.length ? bans.map(b => `<option value="${b}"${b === R.ban ? ' selected' : ''}>${b}반</option>`).join('') : '<option>반 없음</option>'}</select>` +
      `${extra || ''}<span class="sp"></span><button class="btn" id="r-reload" title="학생들이 새로 낸 답안까지 다시 불러오기">${IC('refresh')}새로 고침</button></div>`;
  }
  function render() {
    if (R.shown !== R.view) { R.shown = R.view; $('#rv').scrollTop = 0; }
    const x = cls();
    const v = { result: vResult, student: vStudent, area: vArea, roster: vRoster }[R.view] || vResult;
    $('#rv').innerHTML = v(x);
  }
  const empty = t => `<div class="card pad empty">${t}</div>`;

  function vResult(x) {
    if (!x.rounds.length && T().st.subj === 'soc') return topBar() + empty('아직 이 반에 연 통합사회 회차가 없습니다. 통합사회 문항이 들어오면 <b>시험지 만들기</b>에서 회차를 열 수 있습니다.');
    if (!x.rounds.length) return topBar() + empty('아직 이 반에 연 회차가 없습니다. <b>시험지 만들기</b>에서 문제지를 뽑은 뒤 <b>회차로 열기</b>를 누르세요.');
    const r = x.rounds.find(q => q.no === R.round) || x.rounds[x.rounds.length - 1];
    R.round = r.no;
    const A = x.ans[r.no] || {}, sub = Object.values(A), open = r.status === '열림';
    const scores = sub.map(a => a.score), avg = scores.length ? scores.reduce((p, q) => p + q, 0) / scores.length : 0, total = r.points.reduce((p, q) => p + q, 0);
    const miss = x.students.filter(s => !s.gone && !A[s.no]);
    const sel = `<select class="sel" id="r-round">${x.rounds.slice().reverse().map(q => `<option value="${q.no}"${q.no === r.no ? ' selected' : ''}>${esc(rn(q))} · ${md(q.date)}(${wd(q.date)})${rn(q).includes(q.kind) ? '' : ' ' + esc(q.kind)}${q.status === '열림' ? ' · 열림' : ''}</option>`).join('')}</select>`;
    const state = open ? `<span class="st open"><i class="dot"></i>열림 · 학생이 내는 중</span>` : `<span class="muted">${esc(r.opened.slice(11))} 열림 · ${esc(r.closed.slice(5).replace('-', '/'))} 닫음 · 학생 앱에 정답 공개됨</span>`;
    const btns = (open ? `<button class="btn pri" id="r-close">회차 닫기 · 정답 공개</button>` : `<button class="btn" id="r-reopen">다시 열기</button>`) + `<button class="btn" id="r-csv">엑셀로 받기</button>` +
      `<button class="btn dang" id="r-del" title="잘못 연 회차를 없앱니다">회차 지우기</button>`;
    let h = topBar(sel + kindTag(r.kind) + state + btns);
    h += `<div class="tiles">${tile('제출', `${sub.length} / ${x.students.filter(s => !s.gone).length}`, miss.length ? '미제출 ' + miss.slice(0, 6).map(s => s.no + '번').join(', ') + (miss.length > 6 ? ' 등' : '') : '모두 냄')}` +
      `${tile('평균', sub.length ? fmt(avg) + '점' : '–', fmt(total) + '점 만점')}${tile('가장 높은 점수', sub.length ? fmt(Math.max(...scores)) + '점' : '–')}${tile('가장 낮은 점수', sub.length ? fmt(Math.min(...scores)) + '점' : '–')}</div>`;
    const items = [];
    for (let i = 0; i < r.n; i++) {
      const cnt = [0, 0, 0, 0, 0, 0]; sub.forEach(a => { cnt[+a.ch[i] || 0]++; });
      const right = cnt[+r.ans[i]], rt = sub.length ? Math.round(100 * right / sub.length) : null;
      let wc = 0; for (let c = 1; c <= 5; c++) if (c !== +r.ans[i] && cnt[c] > (wc ? cnt[wc] : 0)) wc = c;
      items.push({ i, rt, wc, wr: wc && sub.length ? Math.round(100 * cnt[wc] / sub.length) : 0, area: r.areas[i], lv: r.levels[i], title: r.titles[i] || r.ids[i] });
    }
    const sh = a => SHORT[a] || a || '';
    // 문항별 정답률은 표로(2026-12-15 선생님 요청: 그래프보다 숫자가 눈에 확연히). 문항이 25개를 넘으면 25개씩 나눠 적는다
    const qtab = [];
    for (let k = 0; k < items.length; k += 25) {
      const part = items.slice(k, k + 25), pad = Array(25 - part.length).fill('<td></td>').join(''), hd = h2 => `<th>${h2}</th>`;
      qtab.push(`<div class="qwrap"><table class="t heat qt"><thead><tr>${hd('번호')}${part.map(q => `<th>${q.i + 1}</th>`).join('')}${pad.replace(/td/g, 'th')}</tr></thead><tbody>` +
        `<tr>${hd('영역')}${part.map(q => `<td class="qa">${esc(sh(q.area))}</td>`).join('')}${pad}</tr>` +
        `<tr>${hd('난이도')}${part.map(q => `<td class="qa">${esc(q.lv)}</td>`).join('')}${pad}</tr>` +
        `<tr>${hd('정답')}${part.map(q => `<td class="qa">${NUM[+r.ans[q.i] - 1]}</td>`).join('')}${pad}</tr>` +
        `<tr class="qr2">${hd('정답률')}${part.map(q => cell(q.rt, `${q.i + 1}번 ${q.title} (${sh(q.area)}·${q.lv})`)).join('')}${pad}</tr>` +
        `<tr>${hd('많이 고른 오답')}${part.map(q => `<td class="qa">${q.wc ? `${NUM[q.wc - 1]}<br><span class="muted">${q.wr}%</span>` : '–'}</td>`).join('')}${pad}</tr>` +
        '</tbody></table></div>');
    }
    h += `<div class="card pad"><h3>문항별 정답률 <span class="muted">${sub.length}명이 낸 답 기준 · 정답률 칸에 마우스를 올리면 문항 제목</span></h3>${sub.length ? qtab.join('') + legend() : '<div class="empty">아직 낸 학생이 없습니다.</div>'}</div>`;
    const rows = x.students.map(s => {
      const a = A[s.no];
      if (!a) return `<tr class="nos"><td>${s.no}</td><td>${esc(s.name)}</td><td colspan="3">미제출</td><td></td></tr>`;
      const wn = []; for (let i = 0; i < r.n; i++) if (a.ch[i] !== r.ans[i]) wn.push(i + 1);
      return `<tr><td>${s.no}</td><td>${esc(s.name)}${s.gone ? ' <span class="muted">(명단에서 뺌)</span>' : ''}</td><td class="n"><b>${fmt(a.score)}</b></td><td class="n">${a.correct}</td><td class="wn">${wn.join(', ')}</td>` +
        `<td>${open ? `<button class="link" data-reset="${s.no}" title="이 학생의 답안을 지워 다시 낼 수 있게 합니다(잘못 눌렀다고 할 때)">다시 내기</button>` : ''}</td></tr>`;
    }).join('');
    const low = items.filter(q => q.rt != null).sort((a, b) => a.rt - b.rt).slice(0, 5);
    const lowRows = low.map(q => `<tr><td>${q.i + 1}번</td><td>${esc(q.title)}</td><td>${sh(q.area)}·${esc(q.lv)}</td><td class="n"><b>${q.rt}%</b></td><td>정답 ${NUM[+r.ans[q.i] - 1]}${q.wc ? ` · ${NUM[q.wc - 1]}을 ${q.wr}%가 고름` : ''}</td></tr>`).join('');
    h += `<div class="two"><div class="card pad"><h3>학생별 점수 <span class="muted">번호 순 · 평균 ${sub.length ? fmt(avg) + '점' : '–'}</span></h3><table class="t"><thead><tr><th>번호</th><th>이름</th><th class="n">점수</th><th class="n">맞은 수</th><th>틀린 번호</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` +
      `<div><div class="card pad"><h3>많이 틀린 문항</h3>${lowRows ? `<table class="t"><thead><tr><th>번호</th><th>문항</th><th>영역·난이도</th><th class="n">정답률</th><th>많이 고른 오답</th></tr></thead><tbody>${lowRows}</tbody></table>` : '<div class="empty">아직 낸 학생이 없습니다.</div>'}</div>` +
      `<div class="card pad"><h3>이 회차</h3><p class="muted">${esc(r.name)} · ${r.n}문항 · ${fmt(total)}점 만점 · 연 선생님 ${esc(r.who || '-')}<br>정답 ${r.ans.split('').map(c => NUM[c - 1]).join(' ')}</p></div></div></div>`;
    return h;
  }

  function vStudent(x) {
    if (!x.students.length) return topBar() + empty('이 반에 등록한 학생이 없습니다. 학생이 학생 답안 앱에서 처음 등록하면 여기에 나옵니다.');
    const s = x.students.find(q => q.no === R.sno) || x.students[0];
    R.sno = s.no;
    const list = x.students.map(q => `<div class="si${q.no === s.no ? ' on' : ''}" data-sno="${q.no}"><span>${q.no}. ${esc(q.name)}</span></div>`).join('');
    const mine = x.rounds.map(r => ({ r, a: (x.ans[r.no] || {})[s.no] })), done = mine.filter(m => m.a);
    // 가장 약한 영역: 이 학생이 답안을 낸 마지막 묶음 기준
    const G = groups(x.rounds, R.grp.s);
    let lastG = null, lastRate = [];
    for (let k = G.length - 1; k >= 0 && !lastG; k--) {
      const v = AREAS.map((_, a) => rate(x, s.no, G[k].rs, a));
      if (v.some(q => q != null)) { lastG = G[k]; lastRate = v; }
    }
    const w = weakest(lastRate);
    let h = topBar(`<b class="sname">${s.no}번 ${esc(s.name)}</b><span class="muted">${x.rounds.length}회차 중 ${done.length}회 제출${s.date ? ' · ' + mdS(s.date) + ' 등록' : ''}</span>`);
    h += `<div class="side2"><div class="card slist">${list}</div><div>`;
    const lastA = done.length ? done[done.length - 1] : null;
    h += `<div class="tiles t2">${tile('이번 점수', lastA ? fmt(lastA.a.score) + '점' : '–', lastA ? esc(rn(lastA.r)) : '')}` +
      `${tile('가장 약한 영역', w >= 0 ? AREAS[w] : '–', w >= 0 ? `${lastG.lab} 정답률 ${lastRate[w]}%` : '')}</div>`;
    // 용도(수업·아침 자습)마다 그래프를 따로 그린다(2026-12-15 선생님 요청). 눈금은 같게.
    const ymax = Math.max(50, ...x.rounds.map(r => r.points.reduce((p, q) => p + q, 0)));
    const kindChart = k => {
      const mk = mine.filter(m => m.r.kind === k), dk = mk.filter(m => m.a);
      const pts = mk.map(m => ({ lab: axisLab(m.r), v: m.a ? m.a.score : null, filled: true, tip: `${m.a ? fmt(m.a.score) + '점' : '미제출'} · ${rn(m.r)} · ${mdS(m.r.date)}` }));
      return `<div class="kh">${kindTag(k)}<span class="muted">${mk.length}회차 중 ${dk.length}회 제출${dk.length ? ' · 평균 ' + fmt(dk.reduce((p, m) => p + m.a.score, 0) / dk.length) + '점' : ''}</span></div>` +
        (mk.length ? lineChart(pts, 900, 200, ymax) : `<div class="empty sm">아직 ${k} 회차가 없습니다.</div>`);
    };
    h += `<div class="card pad"><h3>회차별 점수 <span class="muted">용도별로 따로 · ${fmt(ymax)}점 만점 · 학생 앱에도 같은 그래프가 보임</span></h3>${x.rounds.length ? ['수업', '아침 자습'].map(kindChart).join('') : '<div class="empty">아직 회차가 없습니다.</div>'}</div>`;
    h += `<div class="card pad"><h3>영역별 정답률 <span class="muted">묶는 방법을 고르면 표가 바로 바뀝니다 · 학생에게는 안 보임</span></h3>${grpHtml('s')}`;
    if (G.length) h += `<table class="t heat"><thead><tr><th>영역</th>${G.map(g => `<th>${esc(g.lab)}<div class="gs">${esc(g.sub)}</div></th>`).join('')}</tr></thead><tbody>` +
      AREAS.map((A, a) => `<tr><th>${A}</th>${G.map(g => cell(rate(x, s.no, g.rs, a), `${SHORT[A]} ${g.lab}`)).join('')}</tr>`).join('') + '</tbody></table>' + legend();
    h += '</div>';
    const memos = x.memos.filter(m => m.no === s.no).slice().reverse();
    h += `<div class="card pad"><h3>선생님 메모 <span class="muted">학생에게는 안 보임</span></h3><textarea id="memo-in" placeholder="상담 내용, 다음에 짚어 줄 개념 등"></textarea><div class="row"><span class="sp"></span><button class="btn pri" id="memo-save">메모 남기기</button></div>` +
      (memos.length ? `<ul class="memos">${memos.map(m => `<li><span class="muted">${esc(m.date)}${m.who ? ' · ' + esc(m.who) : ''}</span><div>${esc(m.text).replace(/\n/g, '<br>')}</div></li>`).join('')}</ul>` : '') + '</div>';
    const rows = mine.slice().reverse().map(m => {
      if (!m.a) return `<tr class="nos"><td>${esc(rn(m.r))}</td><td>${mdS(m.r.date)}(${wd(m.r.date)})</td><td>${kindTag(m.r.kind)}</td><td colspan="3">미제출</td></tr>`;
      const wn = []; for (let i = 0; i < m.r.n; i++) if (m.a.ch[i] !== m.r.ans[i]) wn.push(i + 1);
      return `<tr><td>${esc(rn(m.r))}</td><td>${mdS(m.r.date)}(${wd(m.r.date)})</td><td>${kindTag(m.r.kind)}</td><td class="n"><b>${fmt(m.a.score)}</b></td><td class="n">${m.a.correct}/${m.r.n}</td><td class="wn">${wn.join(', ')}</td></tr>`;
    }).join('');
    h += `<div class="card pad"><h3>회차별 기록</h3><table class="t"><thead><tr><th>회차</th><th>날짜</th><th>용도</th><th class="n">점수</th><th class="n">맞은 수</th><th>틀린 번호</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    return h + '</div></div>';
  }

  function vArea(x) {
    if (!x.rounds.length) return topBar() + empty('아직 이 반에 연 회차가 없습니다.');
    const G = groups(x.rounds, R.grp.a);
    let k = R.grp.a.pick; if (!(k >= 0 && k < G.length)) k = G.length - 1;
    R.grp.a.pick = k;
    const g = G[k];
    const sel = `<b>묶음</b><select class="sel" id="a-pick">${G.map((q, i) => `<option value="${i}"${i === k ? ' selected' : ''}>${esc(q.lab)} (${esc(q.sub)})</option>`).join('')}</select>`;
    let h = topBar(grpHtml('a') + sel + '<button class="btn" id="a-csv">엑셀로 받기</button>');
    const tot = AREAS.map((_, a) => rate(x, null, g.rs, a)), tw = weakest(tot);
    let body = `<tr class="tot"><th>${R.ban}반 전체</th>${tot.map((v, a) => cell(v, `${R.ban}반 전체 ${SHORT[AREAS[a]]}`)).join('')}<td class="muted">${tw >= 0 ? SHORT[AREAS[tw]] : ''}</td></tr>`;
    x.students.forEach(s => {
      const v = AREAS.map((_, a) => rate(x, s.no, g.rs, a));
      if (v.every(q => q == null)) { body += `<tr class="nos"><th>${s.no}. ${esc(s.name)}</th><td colspan="7">이 묶음에 낸 답안 없음</td></tr>`; return; }
      const w = weakest(v);
      body += `<tr><th>${s.no}. ${esc(s.name)}</th>${v.map((q, a) => cell(q, `${s.no}번 ${s.name} ${SHORT[AREAS[a]]}`, a === w)).join('')}<td class="muted">${SHORT[AREAS[w]]}</td></tr>`;
    });
    h += `<div class="card pad"><h3>학생 × 영역 정답률 <span class="muted">▼ 그 학생이 가장 약한 영역 · 칸에 마우스를 올리면 설명</span></h3>` +
      `<table class="t heat wide"><thead><tr><th>학생</th>${AREAS.map(a => `<th>${a}</th>`).join('')}<th>약한 영역</th></tr></thead><tbody>${body}</tbody></table>${legend()}</div>`;
    return h;
  }

  function vRoster(x) {
    const app = (R.data && R.data.app) || 'https://inseong-sci.github.io/tongtong/answer.html';
    const cnt = s => x.rounds.filter(r => (x.ans[r.no] || {})[s.no]).length;
    let h = topBar();
    h += `<div class="two r"><div class="card pad"><h3>학생 명단 (${R.ban}반 · ${x.students.filter(s => !s.gone).length}명)</h3>` +
      `<p class="muted">학생이 학생 답안 앱에서 처음 등록하면 여기에 생깁니다. 잘못 등록했으면 '빼기'를 누르면 같은 번호로 다시 등록할 수 있습니다.</p>` +
      (x.students.length ? `<table class="t"><thead><tr><th>번호</th><th>이름</th><th>등록한 날</th><th class="n">낸 회차</th><th></th></tr></thead><tbody>` +
        x.students.filter(s => !s.gone).map(s => `<tr><td>${s.no}</td><td>${esc(s.name)}</td><td>${mdS(s.date)}</td><td class="n">${cnt(s)}/${x.rounds.length}</td>` +
          `<td class="acts"><button class="link" data-ren="${s.no}">이름 고치기</button><button class="link" data-pin="${s.no}">비밀번호 다시 정하기</button><button class="link warn" data-del="${s.no}">빼기</button></td></tr>`).join('') + '</tbody></table>'
        : '<div class="empty">아직 등록한 학생이 없습니다.</div>') + '</div>';
    h += `<div class="card pad"><h3>학생 답안 앱 주소</h3><img class="qr" src="${window.DEMO ? 'demo-qr.svg' : 'answer-qr.svg'}" alt="학생 답안 앱 주소 QR 그림"><p><a href="${esc(app)}" target="_blank" rel="noopener">${esc(app)}</a></p>` +
      `<button class="btn" id="copy-app">주소 복사</button><p class="muted">학생에게 처음 한 번만 알려 주면 됩니다. 그 뒤로는 선생님이 연 회차가 학생 앱에 바로 뜹니다. 화면에 띄워 QR을 찍게 하면 편합니다.</p></div></div>`;
    return h;
  }

  // ---------- 엑셀(CSV) ----------
  function csv(name, rows) {
    const t = '﻿' + rows.map(r => r.map(v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([t], { type: 'text/csv;charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function csvRound() {
    const x = cls(), r = x.rounds.find(q => q.no === R.round); if (!r) return;
    const A = x.ans[r.no] || {};
    const head = ['번호', '이름', '점수', '맞은 수', '틀린 번호'].concat(Array.from({ length: r.n }, (_, i) => `${i + 1}번`));
    const rows = [head, ['정답', '', '', '', ''].concat(r.ans.split(''))];
    x.students.forEach(s => {
      const a = A[s.no];
      if (!a) { rows.push([s.no, s.name, '미제출']); return; }
      const wn = []; for (let i = 0; i < r.n; i++) if (a.ch[i] !== r.ans[i]) wn.push(i + 1);
      rows.push([s.no, s.name, a.score, a.correct, wn.join(' ')].concat(a.ch.split('').map(c => (c === '0' ? '' : c))));
    });
    csv(`통통_${R.ban}반_${rn(r).replace(/[\\/:*?"<>|\s]+/g, '_')}.csv`, rows);
  }
  function csvArea() {
    const x = cls(), G = groups(x.rounds, R.grp.a), g = G[R.grp.a.pick]; if (!g) return;
    const rows = [['학생'].concat(AREAS)];
    rows.push([`${R.ban}반 전체`].concat(AREAS.map((_, a) => rate(x, null, g.rs, a))));
    x.students.forEach(s => rows.push([`${s.no}. ${s.name}`].concat(AREAS.map((_, a) => rate(x, s.no, g.rs, a)))));
    csv(`통통_${R.ban}반_영역통계_${g.lab.replace(/[\\/:*?"<>|\s~…]+/g, '_')}.csv`, rows);
  }

  // ---------- 누르기 ----------
  async function call(payload, okMsg) {
    const { api, st, busy, toast } = T();
    busy('보내는 중…');
    try {
      const r = await api(Object.assign({ code: st.code, rc: rc() }, payload));
      if (!r.ok) { toast('하지 못했습니다: ' + (r.error === 'rc' ? '결과 코드가 맞지 않습니다' : r.error), 6000); return null; }
      if (okMsg) toast(okMsg);
      return r;
    } catch (e) { toast('인터넷 연결을 확인해 주세요: ' + e.message, 6000); return null; }
    finally { busy(false); }
  }
  function ask(html, yes) {
    return new Promise(res => {
      T().dialog(html + `<div class="row" style="margin-top:12px"><span class="sp"></span><button class="btn pri" id="ask-yes">${esc(yes)}</button></div>`);
      const close = $('#dlg-close'), old = close.onclick;
      const done = v => { close.onclick = old; $('#dlg').hidden = true; res(v); };
      $('#ask-yes').onclick = () => done(true);
      close.onclick = () => done(false);
    });
  }

  const rv = $('#rv');
  rv.addEventListener('submit', async e => {
    if (e.target.id !== 'rc-form') return;
    e.preventDefault();
    localStorage.setItem('tt_rc', $('#rc-in').value.trim());
    await load();
  });
  rv.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'r-ban') { R.ban = +t.value; localStorage.setItem('tt_ban', R.ban); R.round = 0; R.sno = 0; R.grp.a.pick = -1; render(); }
    else if (t.id === 'r-round') { R.round = +t.value; render(); }
    else if (t.id === 'a-pick') { R.grp.a.pick = +t.value; render(); }
    else if (t.closest('.grp')) {
      const box = t.closest('.grp'), g = R.grp[box.dataset.g];
      g.mode = box.querySelector('input[type=radio]:checked').value;
      g.n = Math.max(1, Math.min(60, +box.querySelector('.gn').value || 1));
      if (t.classList.contains('gn')) g.mode = 'n';
      if (box.dataset.g === 'a') g.pick = -1;
      render();
    }
  });
  rv.addEventListener('click', async e => {
    const t = e.target, x = R.data && cls();
    if (t.closest('#r-reload')) return load();
    if (t.closest('#r-csv')) return csvRound();
    if (t.closest('#a-csv')) return csvArea();
    const si = t.closest('.si[data-sno]');
    if (si) { R.sno = +si.dataset.sno; render(); return; }
    if (t.closest('#r-close')) {
      const r = x.rounds.find(q => q.no === R.round), A = x.ans[r.no] || {};
      const left = x.students.filter(s => !s.gone && !A[s.no]).length;
      if (!await ask(`<h2>이 회차를 닫을까요?</h2><p><b>${esc(rn(r))}</b> · ${md(r.date)}</p><p>닫으면 학생은 더 낼 수 없고, 학생 앱에 <b>정답</b>이 보입니다.${left ? `<br><b>아직 안 낸 학생 ${left}명</b>이 있습니다.` : ''}</p><p class="muted">실수로 닫았으면 '다시 열기'로 열 수 있습니다(그동안 정답을 본 학생이 있을 수 있음).</p>`, '닫기')) return;
      if (await call({ a: 'closeRound', no: r.no }, `'${rn(r)}' 회차를 닫았습니다. 학생 앱에 정답이 보입니다.`)) { r.status = '닫힘'; r.closed = stampNow(); render(); }
      return;
    }
    if (t.closest('#r-reopen')) {
      const r = x.rounds.find(q => q.no === R.round);
      if (!await ask(`<h2>이 회차를 다시 열까요?</h2><p><b>${esc(rn(r))}</b> · ${md(r.date)}</p><p>학생이 다시 낼 수 있게 되고, 학생 앱에서 정답이 다시 가려집니다. 이미 정답을 본 학생이 있을 수 있습니다.</p>`, '다시 열기')) return;
      if (await call({ a: 'closeRound', no: r.no, reopen: true }, `'${rn(r)}' 회차를 다시 열었습니다.`)) { r.status = '열림'; r.closed = ''; render(); }
      return;
    }
    if (t.closest('#r-del')) {   // 잘못 연 회차 지우기(2026-12-16 선생님 요청)
      const r = x.rounds.find(q => q.no === R.round), n = Object.keys(x.ans[r.no] || {}).length, bans = r.bans.join(', ');
      if (!await ask(`<h2>이 회차를 지울까요?</h2><p><b>${esc(rn(r))}</b> · ${md(r.date)} · ${bans}반</p>` +
        `<p>잘못 연 회차를 없앨 때 씁니다. 지우면 회차 결과와 학생 앱(${bans}반)에서 사라지고, 세트 기록에서도 빠져 겹침 막기·쓴 횟수에 들어가지 않습니다.</p>` +
        (n ? `<p class="msg"><b>이 반에서 이미 낸 학생 ${n}명</b>의 답안도 함께 보이지 않게 됩니다.</p>` : '') +
        `<p class="muted">시트 '회차' 탭에는 상태 '삭제'로 남아 꼭 필요하면 되살릴 수 있습니다.</p>`, n ? '답안과 함께 지우기' : '지우기')) return;
      if (await call({ a: 'deleteRound', no: r.no }, `'${rn(r)}' 회차를 지웠습니다.`)) {
        R.data.rounds = R.data.rounds.filter(q => q.no !== r.no);
        R.data.answers = R.data.answers.filter(a => a.round !== r.no);
        const { st } = T(), ids = r.ids.join(',');   // 시험지 만들기 쪽 세트 기록·쓴 횟수도 맞춘다
        const k = st.sets.findIndex(s => s.date === r.date && s.name === r.name && (s.ids || []).join(',') === ids);
        if (k >= 0) { st.sets.splice(k, 1); r.ids.forEach(id => { if (st.usage[id]) st.usage[id]--; }); }
        R.round = null; render();
      }
      return;
    }
    const rs = t.closest('[data-reset]');
    if (rs) {
      const no = +rs.dataset.reset, s = x.students.find(q => q.no === no);
      if (!await ask(`<h2>${no}번 ${esc(s ? s.name : '')}의 ${R.round}회차 답안을 지울까요?</h2><p>지우면 그 학생이 이 회차에 다시 낼 수 있습니다(회차가 열려 있을 때). 지운 답안은 되살릴 수 없습니다.</p>`, '지우기')) return;
      if (await call({ a: 'resetAnswer', round: R.round, ban: R.ban, no }, '답안을 지웠습니다.')) { R.data.answers = R.data.answers.filter(a => !(a.round === R.round && a.ban === R.ban && a.no === no)); render(); }
      return;
    }
    if (t.closest('#memo-save')) {
      const text = $('#memo-in').value.trim(); if (!text) return;
      if (await call({ a: 'memo', ban: R.ban, no: R.sno, text, who: T().st.who }, '메모를 남겼습니다.')) {
        R.data.memos.push({ ban: R.ban, no: R.sno, date: stampNow(), text, who: T().st.who }); render();
      }
      return;
    }
    if (t.closest('#copy-app')) { try { await navigator.clipboard.writeText((R.data && R.data.app) || ''); T().toast('주소를 복사했습니다.'); } catch (er) { T().toast('복사하지 못했습니다. 주소를 직접 골라 복사해 주세요.'); } return; }
    const ren = t.closest('[data-ren]'), pin = t.closest('[data-pin]'), del = t.closest('[data-del]');
    if (ren || pin || del) {
      const no = +(ren || pin || del).dataset[ren ? 'ren' : pin ? 'pin' : 'del'], s = x.students.find(q => q.no === no);
      if (ren) {
        T().dialog(`<h2>${no}번 이름 고치기</h2><label>이름<input id="ren-in" maxlength="20" value="${esc(s.name)}"></label><div class="row"><span class="sp"></span><button class="btn pri" id="ren-ok">고치기</button></div>`);
        $('#ren-ok').onclick = async () => { const name = $('#ren-in').value.trim(); if (!name) return; $('#dlg').hidden = true; if (await call({ a: 'roster', op: 'rename', ban: R.ban, no, name }, '이름을 고쳤습니다.')) { R.data.students.forEach(q => { if (q.ban === R.ban && q.no === no) q.name = name; }); render(); } };
      } else if (pin) {
        const p = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
        T().dialog(`<h2>${no}번 ${esc(s.name)} 비밀번호 다시 정하기</h2><label>새 비밀번호 4자리<input id="pin-in" inputmode="numeric" maxlength="4" value="${p}"></label><p class="muted">학생에게 새 비밀번호를 알려 주세요. 비밀번호를 여러 번 틀려 막힌 것도 풀립니다.</p><div class="row"><span class="sp"></span><button class="btn pri" id="pin-ok">정하기</button></div>`);
        $('#pin-ok').onclick = async () => { const v = $('#pin-in').value.trim(); if (!/^\d{4}$/.test(v)) return T().toast('숫자 4자리로 넣어 주세요.'); $('#dlg').hidden = true; await call({ a: 'roster', op: 'pin', ban: R.ban, no, pin: v }, `${no}번 비밀번호를 ${v}(으)로 정했습니다.`); };
      } else {
        if (!await ask(`<h2>${no}번 ${esc(s.name)}을(를) 명단에서 뺄까요?</h2><p>빼면 같은 번호로 다시 등록할 수 있습니다. 이미 낸 답안은 남습니다.</p>`, '빼기')) return;
        if (await call({ a: 'roster', op: 'delete', ban: R.ban, no }, '명단에서 뺐습니다.')) { R.data.students = R.data.students.filter(q => !(q.ban === R.ban && q.no === no)); render(); }
      }
    }
  });

  // 마우스를 올리면 설명(그래프·표)
  const tip = $('#tip');
  document.addEventListener('pointermove', e => {
    const t = e.target.closest && e.target.closest('#rv [data-tip]');
    if (!t) { tip.hidden = true; return; }
    tip.textContent = t.dataset.tip; tip.hidden = false;
    tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = (e.clientY + 14) + 'px';
  });

  window.RES = { show, reset() { R.data = null; }, get round() { return R; } };
})();
