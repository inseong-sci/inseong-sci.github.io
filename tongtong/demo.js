/* 통통 시연 모드(2026-12-15 선생님 요청: 다른 선생님들께 결과 화면을 보여 드리기).
   demo.html(교사 화면)·demo-answer.html(학생 답안 앱)에서만 불린다(화면_만들기.py가 index.html·answer.html에 이 파일을 끼워 만듦).
   - 자료는 demo-data.js의 가상 문항·학생·회차뿐. 데이터 창구에 아무것도 보내지 않는다.
   - 시험지 만들기도 가상 문항으로 돈다(2026-12-15 선생님 요청). 문항 내용은 '자리' 글이고, 회차로 열면 회차 결과에 새 회차가 생긴다.
   - 이 브라우저에도 남기지 않는다(진짜 화면의 기억과 섞이지 않게 기억 칸을 메모리로 바꿈). 새로 고치면 처음으로 돌아간다. */
(function () {
  'use strict';
  const D = window.DEMO_DATA;
  const student = /demo-answer/.test(location.pathname);
  const mem = {};
  const store = {
    getItem: k => (Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); },
    removeItem: k => { delete mem[k]; },
  };
  if (student) store.setItem('tta_me', JSON.stringify(D.me));
  else store.setItem('tt_rc', 'demo');
  const T = JSON.parse(JSON.stringify(D.teacher)), S = JSON.parse(JSON.stringify(D.student)), V = JSON.parse(JSON.stringify(D.version));
  const two = n => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
  const stamp = () => { const d = new Date(); return `${today()} ${two(d.getHours())}:${two(d.getMinutes())}`; };

  // 회차로 열기: 데이터 창구 openRound_와 같은 모양으로 회차 결과 자료에 넣는다(학생은 아직 아무도 안 낸 상태)
  function openRound(p) {
    const n = (p.ids || []).length, bans = (p.bans || []).map(Number).filter(b => b >= 1);
    if (!n || !bans.length) return { ok: false, error: 'input' };
    const no = T.rounds.reduce((m, r) => Math.max(m, r.no), 0) + 1, kind = p.kind === '아침 자습' ? '아침 자습' : '수업';
    const name = String(p.name || '').trim().slice(0, 40) || `${no}회차 ${kind}`;
    T.rounds.push({ no, date: today(), kind, bans, name, n, ids: p.ids, ans: p.ans.join(''), points: p.points, areas: p.areas, levels: p.levels,
      titles: p.titles || [], opened: stamp(), closed: '', status: '열림', who: p.who || '' });
    bans.forEach(b => { if (!T.bans.includes(b)) T.bans.push(b); });
    T.bans.sort((a, b) => a - b);
    return { ok: true, no, name };
  }

  // 데이터 창구 grade_·brief_와 같은 채점(학생이 시연에서 직접 내 볼 때)
  function submit(p) {
    const x = S.rounds.find(q => q.no === +p.round), r = T.rounds.find(q => q.no === +p.round);
    if (!x || !r) return { ok: false, error: 'round' };
    if (x.closed) return { ok: false, error: 'closed' };
    if (x.result) return { ok: false, error: 'done', result: x.result };
    const ch = String(p.ch || '');
    if (ch.length !== r.n || !/^[0-5]+$/.test(ch)) return { ok: false, error: 'input' };
    let score = 0, correct = 0;
    const wrong = [];
    for (let i = 0; i < r.n; i++) {
      if (ch[i] === r.ans[i]) { score += r.points[i]; correct++; } else wrong.push({ i: i + 1, mine: +ch[i] });
    }
    const d = new Date(), t = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    x.result = { score: Math.round(score * 10) / 10, total: x.total, correct, n: r.n, wrong, mine: ch, time: t };
    return { ok: true, result: x.result };
  }

  async function api(p) {
    await new Promise(res => setTimeout(res, 300));     // 진짜처럼 잠깐 기다림
    switch (p.a) {
      case 'version': return V;
      case 'bank': return Object.assign({ ok: true }, D.bank);
      case 'saveSet': return { ok: true };               // 화면이 저장한 세트를 스스로 목록에 넣는다
      case 'openRound': return openRound(p);
      case 'results': return T;                          // 같은 묶음을 돌려줘야 화면에서 고친 것(회차 닫기·메모 등)이 남는다
      case 'closeRound': case 'resetAnswer': case 'roster': case 'memo': return { ok: true };
      case 'deleteRound': T.rounds = T.rounds.filter(r => r.no !== +p.no); T.answers = T.answers.filter(a => a.round !== +p.no); return { ok: true };
      case 'sRecord': return S;
      case 'sSubmit': return submit(p);
      default: return { ok: false, error: '시연 화면에서는 할 수 없어요' };
    }
  }
  window.DEMO = { store, api };

  // 위쪽 안내 띠 + 진짜 화면에만 있는 단추 숨기기
  const css = `.demo-bar{background:#fff4d6;border-bottom:1px solid #f0d58a;color:#5a4300;font-size:13px;line-height:1.5;padding:7px 14px;display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;justify-content:center;text-align:center}
.demo-bar b{color:#3d2e00}.demo-bar a,.demo-bar button{font:inherit;font-weight:700;color:#1757ac;background:#fff;border:1px solid #c9d8ee;border-radius:6px;padding:3px 10px;cursor:pointer;text-decoration:none}
.demo-qr{position:fixed;inset:0;background:rgba(20,24,32,.45);display:flex;align-items:center;justify-content:center;z-index:200}
.demo-qr>div{background:#fff;border-radius:12px;padding:20px 24px;text-align:center;max-width:320px}.demo-qr img{width:220px;height:220px;display:block;margin:10px auto}
#logout,#out{display:none!important}`;
  document.addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const bar = document.createElement('div'); bar.className = 'demo-bar';
    bar.innerHTML = student
      ? `<span><b>시연 화면</b> · 가상 학생 <b>${D.me.ban}반 ${D.me.no}번 ${D.me.name}</b>으로 들어와 있어요. 답을 내 봐도 저장되지 않고, 새로 고치면 처음으로 돌아가요.</span>`
      : `<span><b>시연 화면</b> · 가상 문항 ${D.bank.items.length}개(내용은 '자리' 글), 가상 학생 ${T.students.length}명(${T.bans.join('·')}반), 회차 ${T.rounds.length}개입니다. 눌러 봐도 저장되지 않고, 새로 고치면 처음으로 돌아갑니다.</span>` +
        `<button type="button" id="demo-qr-btn"><svg class="ic" aria-hidden="true"><use href="#i-phone"/></svg>학생 화면 시연 (QR)</button>`;
    document.body.insertBefore(bar, document.body.firstChild);
    const qb = document.getElementById('demo-qr-btn');
    if (qb) qb.onclick = () => {
      const m = document.createElement('div'); m.className = 'demo-qr';
      m.innerHTML = `<div><b>학생 화면 시연</b><img src="demo-qr.svg" alt="학생 화면 시연 주소 QR 그림"><p style="margin:0 0 12px;font-size:13px;color:#5d6675">폰으로 찍으면 가상 학생(${D.me.ban}반 ${D.me.no}번 ${D.me.name})의 답안 앱이 열립니다.</p>` +
        `<a href="demo-answer.html?v=0" target="_blank" rel="noopener" style="font-weight:700;color:#1757ac">이 컴퓨터에서 열기</a> · <a href="#" data-x style="color:#5d6675">닫기</a></div>`;
      m.onclick = e => { if (e.target === m || e.target.closest('[data-x]')) { e.preventDefault(); m.remove(); } };
      document.body.appendChild(m);
    };
  });
})();
