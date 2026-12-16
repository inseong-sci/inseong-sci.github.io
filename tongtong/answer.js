/* 통통 답안 — 학생 화면 동작(2026-12-14).
   학생은 종이 시험지에서 풀고, 여기서 번호마다 답을 눌러 낸다. 채점은 데이터 창구에서 한다.
   정답은 선생님이 회차를 닫은 뒤에만 받는다. 이 기기에는 반·번호·이름·비밀번호를 기억해 둔다('나가기'를 누르면 지움). */
(function () {
  'use strict';
  // 시연 화면(demo.html·demo-answer.html, web/demo.js)에서는 기억 칸을 메모리로 바꿔 진짜 화면의 기억과 섞이지 않게 한다
  const localStorage = window.DEMO ? window.DEMO.store : window.localStorage;
  const $ = s => document.querySelector(s);
  const CFG = window.CONFIG || {};
  const API = CFG.localApi || CFG.api;
  const NUM = '①②③④⑤';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const md = d => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d || ''); return m ? `${+m[2]}월 ${+m[3]}일` : (d || ''); };
  const mdS = d => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d || ''); return m ? `${+m[2]}/${+m[3]}` : (d || ''); };
  const kindTag = k => `<span class="tag${k === '수업' ? '' : ' m'}">${esc(k)}</span>`;
  // 과목 이름(2026-12-16 선생님 요청). 과목이 적히지 않은 회차는 통합과학
  const subjOf = r => r.subject || '통합과학';
  const subjTag = r => `<span class="stag${subjOf(r) === '통합사회' ? ' soc' : ''}">${esc(subjOf(r))}</span>`;
  const IC = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const fmt = x => String(+(+x).toFixed(1));
  // 회차 이름: 선생님이 회차를 열 때 넣은 이름(비우면 '7회차 수업'). 옛 데이터 창구처럼 이름이 없으면 번호로.
  const rn = r => r.name || `${r.no}회차`;
  // 그래프 가로축 글자: 기본 이름이면 용도를 떼고(그래프가 이미 용도별), 길면 줄인다
  const axisLab = r => { const s = rn(r); return s === `${r.no}회차 ${r.kind}` ? `${r.no}회차` : s; };
  const textW = s => [...s].reduce((w, c) => w + (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3\u4e00-\u9fff]/.test(c) ? 11 : 6.5), 0);
  const clip = (s, maxW) => { if (textW(s) <= maxW) return s; let o = ''; for (const c of s) { if (textW(o + c + '…') > maxW) break; o += c; } return o + '…'; };
  const ERR = {
    pin: '비밀번호가 맞지 않아요.', nostudent: '등록되지 않은 반·번호예요. 처음이면 등록해 주세요.',
    locked: '비밀번호를 여러 번 틀려서 10분 동안 막혔어요. 잊었으면 선생님께 말씀드리세요.',
    exists: '이 반·번호는 이미 등록되어 있어요. 다른 기기에서 등록했다면 아래 "이미 등록했어요"로 들어오세요. 내가 등록한 게 아니면 선생님께 말씀드리세요.',
    input: '입력한 내용을 다시 확인해 주세요.', closed: '선생님이 이 회차를 닫았어요. 이제 낼 수 없어요.',
    round: '우리 반 회차가 아니에요.', busy: '지금 내는 친구가 많아요. 잠시 뒤에 다시 눌러 주세요.',
  };
  let me = null;
  let tm = null, tmT = null;   // 타이머(아래 '타이머' 절). show()가 처음부터 쓰므로 여기서 만든다
  try { me = JSON.parse(localStorage.getItem('tta_me') || 'null'); } catch (e) { me = null; }

  // ---------- 서버(몰리면 잠깐 기다렸다 다시) ----------
  async function api(payload, quietBusy) {
    if (window.DEMO) return window.DEMO.api(payload);     // 시연 화면: 가상 자료만
    if (!API) throw new Error('데이터 창구 주소가 없어요');
    for (let t = 0; t < 5; t++) {
      try {
        const r = await fetch(API, { method: 'POST', body: JSON.stringify(payload) });
        if (!r.ok) throw new Error('응답 ' + r.status);
        const o = await r.json();
        if (o.error !== 'busy') return o;
      } catch (e) {
        if (t === 4) throw e;
      }
      if (!quietBusy) busy('보내는 중… (친구들이 한꺼번에 내고 있어 잠깐 기다려요)');
      await new Promise(res => setTimeout(res, 1200 + Math.random() * 2500 * (t + 1)));
    }
    return { ok: false, error: 'busy' };
  }
  const who = () => ({ ban: me.ban, no: me.no, pin: me.pin });

  // ---------- 작은 도움 ----------
  function busy(text) { if (text === false) { $('#busy').hidden = true; return; } $('#busy-text').textContent = text; $('#busy').hidden = false; }
  let toastT = 0;
  function toast(text, ms) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms || 3000); }
  function ask(html, yes, no) {
    return new Promise(res => {
      $('#dlg-body').innerHTML = html;
      $('#dlg-foot').innerHTML = (no ? `<button class="btn" data-v="0">${esc(no)}</button>` : '') + `<button class="btn pri" data-v="1">${esc(yes)}</button>`;
      $('#dlg').hidden = false;
      $('#dlg-foot').onclick = e => { const b = e.target.closest('button[data-v]'); if (!b) return; $('#dlg').hidden = true; res(b.dataset.v === '1'); };
    });
  }
  function show(id) {
    document.querySelectorAll('.view').forEach(v => { v.hidden = v.id !== id; });
    $('#ans-bar').hidden = id !== 'v-ans';
    clearInterval(tmT); tmT = null;
    if (id === 'v-ans') { document.documentElement.style.setProperty('--toph', $('.top').offsetHeight + 'px'); tmT = setInterval(tmPaint, 500); }
    $('#who').textContent = me && me.name ? `${me.ban}반 ${me.no}번 ${me.name}` : '등록 전';
    $('#out').hidden = !me;
    window.scrollTo(0, 0);
  }
  function banOptions(sel) { sel.innerHTML = '<option value="">반</option>' + Array.from({ length: 9 }, (_, i) => `<option value="${i + 1}">${i + 1}반</option>`).join(''); }
  banOptions($('#r-ban')); banOptions($('#l-ban'));

  // ---------- 등록·들어가기 ----------
  $('#to-login').onclick = () => { $('#login-msg').textContent = ''; show('v-login'); };
  $('#to-reg').onclick = () => { $('#reg-msg').textContent = ''; show('v-reg'); };
  $('#f-reg').addEventListener('submit', async e => {
    e.preventDefault();
    const ban = +$('#r-ban').value, no = +$('#r-no').value, name = $('#r-name').value.trim(), pin = $('#r-pin').value.trim();
    const m = $('#reg-msg');
    if (!ban || !no || !name) return (m.textContent = '반·번호·이름을 모두 적어 주세요.');
    if (!/^\d{4}$/.test(pin)) return (m.textContent = '비밀번호는 숫자 4자리예요.');
    if (pin !== $('#r-pin2').value.trim()) return (m.textContent = '비밀번호 두 개가 서로 달라요.');
    const okGo = await ask(`<h3>이대로 등록할까요?</h3><p style="font-size:18px"><b>${ban}반 ${no}번 ${esc(name)}</b></p><p class="muted">반·번호가 틀리면 다른 친구 자리로 등록돼요.</p>`, '등록', '다시 보기');
    if (!okGo) return;
    busy('등록하는 중…');
    try {
      const r = await api({ a: 'sReg', ban, no, name, pin });
      if (!r.ok) { m.textContent = ERR[r.error] || ('등록하지 못했어요: ' + r.error); return; }
      me = { ban, no, pin, name: r.name };
      localStorage.setItem('tta_me', JSON.stringify(me));
      await home();
    } catch (x) { m.textContent = '인터넷 연결을 확인하고 다시 눌러 주세요.'; }
    finally { busy(false); }
  });
  $('#f-login').addEventListener('submit', async e => {
    e.preventDefault();
    const ban = +$('#l-ban').value, no = +$('#l-no').value, pin = $('#l-pin').value.trim();
    const m = $('#login-msg');
    if (!ban || !no || !/^\d{4}$/.test(pin)) return (m.textContent = '반·번호·비밀번호 4자리를 넣어 주세요.');
    busy('확인하는 중…');
    try {
      const r = await api({ a: 'sRecord', ban, no, pin });
      if (!r.ok) { m.textContent = ERR[r.error] || ('들어가지 못했어요: ' + r.error); return; }
      me = { ban, no, pin, name: r.name };
      localStorage.setItem('tta_me', JSON.stringify(me));
      rec = r.rounds || []; endedAll = false;
      renderHome();
    } catch (x) { m.textContent = '인터넷 연결을 확인하고 다시 눌러 주세요.'; }
    finally { busy(false); }
  });
  $('#out').onclick = async () => {
    if (!await ask('<h3>이 기기에서 나갈까요?</h3><p class="muted">이 기기에 기억한 반·번호·비밀번호를 지워요. 내 기록은 지워지지 않아요. 다시 들어올 때는 "이미 등록했어요"로 들어오면 돼요.</p>', '나가기', '그대로 두기')) return;
    localStorage.removeItem('tta_me'); me = null; show('v-login');
  };

  // ---------- 처음 화면: 열린 회차 + 끝난 회차 ----------
  // 2026-12-15 선생님 요청: 끝난 회차도 처음 화면에 보여 정답을 바로 확인하게 한다.
  // 회차 목록은 sRecord 하나로 받는다(열림 = 답 내기, 닫힘 = 점수·정답 보기). 내 기록 그래프도 같은 자료를 쓴다.
  const END_N = 8;
  let rec = [], opens = [], ended = [], endedAll = false;
  async function home() {
    busy('회차를 불러오는 중…');
    try {
      const r = await api({ a: 'sRecord', ...who() });
      if (!r.ok) {
        if (r.error === 'pin' || r.error === 'nostudent') { localStorage.removeItem('tta_me'); me = null; show('v-login'); $('#login-msg').textContent = ERR[r.error]; return; }
        toast(ERR[r.error] || ('불러오지 못했어요: ' + r.error), 5000); return;
      }
      if (r.name && r.name !== me.name) { me.name = r.name; localStorage.setItem('tta_me', JSON.stringify(me)); }
      rec = r.rounds || [];
      renderHome();
    } catch (x) { toast('인터넷 연결을 확인하고 새로 고침을 눌러 주세요.', 5000); show('v-home'); }
    finally { busy(false); }
  }
  function renderHome() {
    opens = rec.filter(x => !x.closed);
    ended = rec.filter(x => x.closed).reverse();
    $('#opens').innerHTML = opens.length ? opens.map((o, i) => {
      const d = o.result;
      return `<div class="rc">${subjTag(o)} ${kindTag(o.kind)} <b>${esc(rn(o))}</b> · ${md(o.date)} · ${o.n}문항` +
        (d ? `<div style="margin-top:6px">✓ 냈어요 · <b>${fmt(d.score)}</b> / ${fmt(d.total)}점 · ${d.correct}문항 맞음</div><button class="btn" data-see="${i}">결과 보기</button>`
          : `<button class="btn pri" data-go="${i}">답 내기</button>`) + '</div>';
    }).join('') : '<div class="empty sm">지금 열린 회차가 없어요. 선생님이 회차를 열면 여기에 떠요.</div>';
    const shown = endedAll ? ended : ended.slice(0, END_N);
    $('#ended').innerHTML = ended.length ? shown.map((x, i) => `<button class="er" data-end="${i}">${kindTag(x.kind)}<span class="nm"><b>${esc(rn(x))}</b> <span class="muted"><span class="sj${subjOf(x) === '통합사회' ? ' soc' : ''}">${esc(subjOf(x))}</span> ${mdS(x.date)}</span></span>` +
      (x.result ? `<span class="sc"><b>${fmt(x.result.score)}</b><span class="muted"> / ${fmt(x.result.total)}점</span></span>` : '<span class="muted">미제출</span>') + '<span class="go">정답 ›</span></button>').join('') +
      (ended.length > shown.length ? `<button class="link c" id="end-more">지난 회차 ${ended.length - shown.length}개 더 보기</button>` : '')
      : '<div class="empty sm">아직 끝난 회차가 없어요. 선생님이 회차를 닫으면 여기서 정답을 볼 수 있어요.</div>';
    show('v-home');
  }
  $('#reload').onclick = home;
  $('#opens').addEventListener('click', e => {
    const g = e.target.closest('[data-go]'), s = e.target.closest('[data-see]');
    if (g) openAnswer(opens[+g.dataset.go]);
    if (s) { const o = opens[+s.dataset.see]; showResult(o, o.result, false); }
  });
  $('#ended').addEventListener('click', e => {
    if (e.target.closest('#end-more')) { endedAll = true; renderHome(); return; }
    const b = e.target.closest('[data-end]'); if (!b) return;
    const x = ended[+b.dataset.end];
    if (x.result) return showResult(x, x.result, true);
    if (x.key) ask(`<h3>${esc(rn(x))} 정답표</h3><p class="muted">내지 않은 회차예요.</p><div class="agrid">` +
      x.key.split('').map((a, i) => `<div class="ac"><b>${i + 1}</b><span>${NUM[+a - 1]}</span></div>`).join('') + '</div>', '닫기');
  });

  // ---------- 답 누르기 ----------
  let cur = null, picks = [];
  const draftKey = o => `tta_d_${me.ban}_${me.no}_${o.no}`;
  function openAnswer(o) {
    cur = o;
    try { picks = JSON.parse(localStorage.getItem(draftKey(o)) || 'null'); } catch (e) { picks = null; }
    if (!Array.isArray(picks) || picks.length !== o.n) picks = Array(o.n).fill(0);
    $('#ans-head').innerHTML = `<div>${subjTag(o)} ${kindTag(o.kind)} <b>${esc(rn(o))}</b> · ${md(o.date)}</div><div class="muted">${o.n}문항 · 종이 시험지에서 푼 답을 눌러 주세요. 다시 누르면 지워져요.</div>`;
    tmLoad(o); tmPaint();
    $('#omr').innerHTML = picks.map((p, i) => `<div class="orow" data-q="${i}"><b>${i + 1}</b>` +
      [1, 2, 3, 4, 5].map(c => `<button class="ob" data-c="${c}" aria-label="${i + 1}번 ${c}번 답">${NUM[c - 1]}</button>`).join('') + '</div>').join('');
    paint();
    show('v-ans');
  }
  function paint() {
    document.querySelectorAll('#omr .orow').forEach((row, i) => {
      row.classList.toggle('empty', !picks[i]);
      row.querySelectorAll('.ob').forEach(b => b.classList.toggle('on', +b.dataset.c === picks[i]));
    });
    const blank = picks.map((p, i) => (p ? 0 : i + 1)).filter(Boolean);
    $('#ans-count').innerHTML = `<b>${picks.length - blank.length}</b> / ${picks.length} 입력` +
      (blank.length && blank.length < picks.length ? ` · <span class="miss">${blank.length > 4 ? blank.slice(0, 4).join(', ') + ' 등' : blank.join(', ')}번 비었음</span>` : '');
  }
  $('#omr').addEventListener('click', e => {
    const b = e.target.closest('.ob'); if (!b) return;
    const i = +b.closest('.orow').dataset.q, c = +b.dataset.c;
    picks[i] = picks[i] === c ? 0 : c;
    localStorage.setItem(draftKey(cur), JSON.stringify(picks));
    paint();
  });
  // ---------- 타이머(2026-12-16 선생님 요청: 학생이 켜는 타이머, 시간은 수능 탐구에 맞춤) ----------
  // 20문항 30분(2027 수능까지 탐구 과목당), 25문항 40분(2028 수능 통합과학). 끝 시각을 기기에 적어 두므로
  // 새로 고치거나 처음 화면에 다녀와도 이어진다. 5분 남음·끝에 알림만 주고 제출은 막지 않는다.
  const timerKey = o => `tta_t_${me.ban}_${me.no}_${o.no}`;
  const tmDur = o => (o.n > 20 ? 40 : 30) * 60000;
  const tmLeft = () => (tm.end ? tm.end - Date.now() : tm.left);
  const mmss = ms => { const s = Math.ceil(Math.abs(ms) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  function tmLoad(o) {
    try { tm = JSON.parse(localStorage.getItem(timerKey(o)) || 'null'); } catch (e) { tm = null; }
    if (!tm || typeof tm !== 'object' || !tm.dur) tm = { dur: tmDur(o), left: tmDur(o), end: 0 };
  }
  const tmSave = () => localStorage.setItem(timerKey(cur), JSON.stringify(tm));
  function tmPaint() {
    if (!cur || !tm) return;
    const left = tmLeft(), run = !!tm.end, fresh = !run && tm.left === tm.dur, min = tm.dur / 60000;
    if (run && left <= 5 * 60000 && left > 0 && !tm.a5) { tm.a5 = 1; tmSave(); toast('5분 남았어요.', 4000); if (navigator.vibrate) navigator.vibrate(200); }
    if (run && left <= 0 && !tm.a0) { tm.a0 = 1; tmSave(); toast('시간이 끝났어요. 답을 다 눌렀으면 제출해 주세요.', 6000); if (navigator.vibrate) navigator.vibrate([200, 100, 200]); }
    const el = $('#tmr');
    el.className = 'tmr' + (run && left <= 0 ? ' over' : run && left <= 5 * 60000 ? ' warn' : '');
    const note = fresh ? `타이머 ${min}분<br>수능 탐구 시간(${cur.n}문항)` : !run ? '멈춤' : left > 0 ? `남은 시간 · ${min}분 중` : `${mmss(left)} 지났어요<br>제출은 할 수 있어요`;
    const btns = fresh ? `<button class="btn pri" data-t="go">${IC('play')}시작</button>`
      : !run ? `<button class="btn" data-t="reset">처음으로</button><button class="btn pri" data-t="go">${IC('play')}계속</button>`
      : left > 0 ? `<button class="btn" data-t="pause">${IC('pause')}멈춤</button>` : '<button class="btn" data-t="reset">끄기</button>';
    const html = `<span class="tt">${run && left <= 0 ? '시간 끝' : mmss(left)}</span><span class="tl">${note}</span>${btns}`;
    if (el.innerHTML !== html) el.innerHTML = html;
  }
  $('#tmr').addEventListener('click', async e => {
    const b = e.target.closest('[data-t]'); if (!b || !tm) return;
    const t = b.dataset.t;
    if (t === 'go') tm.end = Date.now() + tm.left;
    else if (t === 'pause') { tm.left = Math.max(0, tm.end - Date.now()); tm.end = 0; }
    else if (t === 'reset') {
      if (tmLeft() > 0 && !await ask(`<h3>타이머를 처음으로</h3><p class="muted">${tm.dur / 60000}분부터 다시 셀 수 있게 돌려 놓아요.</p>`, '처음으로', '그대로')) return;
      tm = { dur: tm.dur, left: tm.dur, end: 0 };
    }
    tmSave(); tmPaint();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && tmT) tmPaint(); });   // 화면이 꺼졌다 켜지면 바로 맞춤

  $('#ans-send').onclick = async () => {
    const blank = picks.map((p, i) => (p ? 0 : i + 1)).filter(Boolean);
    if (blank.length === picks.length) return toast('아직 하나도 누르지 않았어요.');
    const q = blank.length
      ? `<h3>빈 번호가 있어요</h3><p><b>${blank.join(', ')}번</b>이 비었어요. 빈 번호는 틀린 것으로 채점돼요.</p><p class="muted">제출은 한 번만 할 수 있어요.</p>`
      : `<h3>제출할까요?</h3><p class="muted">제출은 한 번만 할 수 있어요. 낸 뒤에는 고칠 수 없어요.</p>`;
    if (!await ask(q, '제출', '더 보기')) return;
    busy('채점하는 중…');
    try {
      const r = await api({ a: 'sSubmit', ...who(), round: cur.no, ch: picks.join('') });
      if (r.ok || r.error === 'done') {
        localStorage.removeItem(draftKey(cur)); localStorage.removeItem(timerKey(cur));
        if (r.error === 'done') toast('이미 낸 회차예요. 처음 낸 결과를 보여 줄게요.', 4000);
        showResult(cur, r.result, false);
      } else toast(ERR[r.error] || ('내지 못했어요: ' + r.error), 6000);
    } catch (x) { toast('인터넷 연결을 확인하고 다시 제출해 주세요. 누른 답은 이 기기에 남아 있어요.', 6000); }
    finally { busy(false); }
  };

  // ---------- 결과 ----------
  function showResult(o, res, closed) {
    $('#res-head').className = 'open' + (closed ? ' done' : '');
    $('#res-head').innerHTML = `<div>${subjTag(o)} ${kindTag(o.kind)} <b>${esc(rn(o))}</b> ${closed ? '· 선생님이 닫음 · 정답 공개' : '제출 완료'}</div><div class="muted">${md(o.date)}${res.time ? ' · 낸 시각 ' + esc(res.time.slice(11)) : ''}</div>`;
    $('#res-score').textContent = fmt(res.score);
    $('#res-total').textContent = `/ ${fmt(res.total)}점`;
    $('#res-n').innerHTML = `${res.n}문항 중 <b>${res.correct}문항</b> 맞았어요`;
    $('#res-wh').textContent = res.wrong.length ? `틀린 번호 ${res.wrong.length}개` : '모두 맞았어요!';
    $('#res-wrong').innerHTML = res.wrong.map(w => `<span class="chip"><b>${w.i}번</b> 내 답 ${w.mine ? NUM[w.mine - 1] : '안 고름'}${closed && w.ans ? ' → 정답 ' + NUM[w.ans - 1] : ''}</span>`).join('');
    if (closed && res.key) {
      const bad = new Set(res.wrong.map(w => w.i));
      $('#res-key').innerHTML = '<h3>정답표</h3><div class="agrid">' + res.key.split('').map((a, i) =>
        `<div class="ac${bad.has(i + 1) ? ' x' : ''}"><b>${i + 1}</b><span>${NUM[+a - 1]}</span></div>`).join('') + '</div>';
      $('#res-note').textContent = '색칠한 칸이 내가 틀린 문항이에요.';
    } else {
      $('#res-key').innerHTML = '';
      $('#res-note').innerHTML = '정답은 선생님이 회차를 닫으면 보여요.<br>(아직 푸는 친구가 있을 수 있어서)';
    }
    show('v-res');
  }
  $('#res-home').onclick = home;

  // ---------- 내 기록: 점수 변화 그래프만(2026-12-15 선생님 요청, 회차별 표는 처음 화면 '끝난 회차'로 옮김) ----------
  $('#to-rec').onclick = () => renderRecord();
  $('#rec-home').onclick = home;
  function renderRecord() {
    // 용도(수업·아침 자습)마다 그래프를 따로 그린다(2026-12-15 선생님 요청). 눈금은 같게.
    const ymax = Math.max(50, ...rec.filter(x => x.result).map(x => x.result.total));
    $('#rec-chart').innerHTML = ['수업', '아침 자습'].map(k => {
      const done = rec.filter(x => x.kind === k && x.result);
      const avg = done.length ? done.reduce((p, x) => p + x.result.score, 0) / done.length : 0;
      return `<div class="kh">${kindTag(k)}${done.length ? `<span class="muted">${done.length}회 · 평균 ${fmt(avg)}점</span>` : ''}</div>` +
        (done.length ? lineChart(done, k, ymax) : `<div class="empty sm">아직 낸 ${k} 회차가 없어요.</div>`);
    }).join('');
    show('v-rec');
  }
  function lineChart(rows, kind, ymax) {
    const W = 340, H = 170, L = 28, R = 30, T = 12, B = 26, iw = W - L - R, ih = H - T - B;
    const X = i => L + (rows.length > 1 ? iw * i / (rows.length - 1) : iw / 2), Y = v => T + ih * (1 - v / ymax);
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${kind} 회차별 내 점수 그래프">`;
    for (let t = 0; t <= ymax; t += 10) s += `<line x1="${L}" x2="${L + iw}" y1="${Y(t)}" y2="${Y(t)}" stroke="${t ? '#e7e7e7' : '#c2c2c2'}"/><text x="${L - 6}" y="${Y(t) + 4}" text-anchor="end" class="tk">${t}</text>`;
    // 가로축 = 회차 이름(2026-12-15 선생님 요청). 글자가 겹치지 않게 마지막 회차부터 거꾸로 건너뛰며 적는다
    const labs = rows.map(x => clip(axisLab(x), 84)), lw = Math.max(...labs.map(textW)) + 10;
    const gap = rows.length > 1 ? iw / (rows.length - 1) : iw, step = Math.max(1, Math.ceil(lw / gap));
    for (let i = rows.length - 1; i >= 0; i -= step) { const w = textW(labs[i]) / 2, cx = Math.min(W - w, Math.max(w, X(i))); s += `<text x="${cx}" y="${H - 8}" text-anchor="middle" class="tk">${esc(labs[i])}</text>`; }
    s += `<polyline fill="none" stroke="#257de0" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${rows.map((x, i) => X(i) + ',' + Y(x.result.score)).join(' ')}"/>`;
    rows.forEach((x, i) => {
      s += `<circle cx="${X(i)}" cy="${Y(x.result.score)}" r="6" fill="#fff"/><circle cx="${X(i)}" cy="${Y(x.result.score)}" r="4.5" fill="#257de0" stroke="#257de0" stroke-width="2"><title>${esc(rn(x))} ${fmt(x.result.score)}점</title></circle>`;
    });
    // 점마다 점수(2026-12-15 선생님 요청: 폰은 마우스를 올릴 수 없으니 글자로). 점 위에 적고, 위가 좁거나 옆 글자와 겹치면 아래에,
    // 둘 다 겹치면 건너뛴다. 최근 회차부터 자리를 잡는다(최근 점수가 늘 보이게).
    const boxes = [], hit = b => boxes.some(o => b.x1 < o.x2 + 2 && o.x1 < b.x2 + 2 && b.y1 < o.y2 + 1 && o.y1 < b.y2 + 1);
    for (let i = rows.length - 1; i >= 0; i--) {
      const v = fmt(rows[i].result.score), y = Y(rows[i].result.score), w = v.length * 6.8 + 2;
      const cx = Math.min(W - w / 2, Math.max(L - 2 + w / 2, X(i)));   // 왼쪽 눈금 숫자와 붙지 않게
      const up = y - 9, down = y + 19;
      const tries = (up - 11 < 0 ? [down, up] : [up, down]).filter(ty => ty <= T + ih - 3 || ty === up);
      for (const ty of tries) {
        const b = { x1: cx - w / 2, x2: cx + w / 2, y1: ty - 11, y2: ty + 2 };
        if (hit(b)) continue;
        boxes.push(b);
        s += `<text x="${cx}" y="${ty}" text-anchor="middle" class="${i === rows.length - 1 ? 'vl' : 'pv'}">${v}</text>`;
        break;
      }
    }
    s += '</svg>';
    return s;
  }

  // ---------- 시작 ----------
  if (me && me.ban && me.no && me.pin) home();
  else show('v-reg');
})();
