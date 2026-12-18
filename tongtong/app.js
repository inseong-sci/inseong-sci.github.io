/* 통통 시험지 만들기 — 화면 동작.
   자료는 데이터 창구(앱스 스크립트 웹앱, CONFIG.api)에서 교사 코드로 받아 이 브라우저(IndexedDB)에 보관한다.
   문항 내용은 이 화면 파일(GitHub)에 들어 있지 않다. */
(function () {
  'use strict';
  // 시연 화면(demo.html·demo-answer.html, web/demo.js)에서는 기억 칸을 메모리로 바꿔 진짜 화면의 기억과 섞이지 않게 한다
  const localStorage = window.DEMO ? window.DEMO.store : window.localStorage;
  const $ = s => document.querySelector(s);
  const CFG = window.CONFIG || {};
  const NUM = TT.NUM;
  const { AREAS, SHORT, FORMATS } = PICK;
  const LVCLS = { '하': '', '중': 'm', '상': 'h' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const plain = s => String(s || '').replace(/<[^>]+>/g, '');

  const st = {
    code: localStorage.getItem('tt_code') || '', who: localStorage.getItem('tt_who') || '',
    bank: null, pool: [], byId: {}, usage: {}, updates: [], sets: [], newIds: new Set(),
    n: 25, area: FORMATS[25].area.slice(), items: [], points: [], docs: null, tab: 'list', kind: 'q', page: 1,
  };

  // ---------- 서버 ----------
  let localData = null;
  async function post(url, payload) {
    const r = await fetch(url, { method: 'POST', body: JSON.stringify(payload) });
    if (!r.ok) throw new Error('데이터 창구 응답 ' + r.status);
    return r.json();
  }
  async function api(payload) {
    if (window.DEMO) return window.DEMO.api(payload);     // 시연 화면: 가상 자료만
    if (CFG.local) {                                   // 이 PC에서 시험할 때만(공개 화면에는 없음)
      localData = localData || await (await fetch(CFG.local)).json();
      if (payload.a === 'bank') return { ok: true, items: localData.items, figs: localData.figs };
      if (payload.a === 'version') {
        const o = { ok: true, version: localData.version, usage: localData.usage || {}, updates: localData.updates || [], sets: localData.sets || [] };
        if (CFG.localApi) {                            // 시험 서버(tools/답안_시험서버.mjs)가 있으면 세트 기록은 거기서
          try { const v = await post(CFG.localApi, payload); if (v.ok) { o.usage = v.usage; o.sets = v.sets; } } catch (e) { /* 없으면 묶음 것 */ }
        }
        return o;
      }
      if (CFG.localApi) return post(CFG.localApi, payload);
      if (payload.a === 'saveSet') { (localData.sets = localData.sets || []).unshift({ date: new Date().toISOString().slice(0, 10), name: payload.name, who: payload.who, n: payload.ids.length, ids: payload.ids }); return { ok: true }; }
      return { ok: false, error: 'local' };
    }
    if (!CFG.api) throw new Error('데이터 창구 주소가 없습니다');
    // 학생들이 한꺼번에 낼 때 데이터 창구가 바쁘면('busy') 잠깐 기다렸다 다시 보낸다
    for (let t = 0; ; t++) {
      const o = await post(CFG.api, payload);
      if (o.error !== 'busy' || t >= 3) return o;
      await new Promise(res => setTimeout(res, 1500 * (t + 1)));
    }
  }

  const idb = window.DEMO ? { get: async () => null, set: async () => {}, del: async () => {} } : {   // 시연 화면은 진짜 문항 보관함을 건드리지 않는다
    open() {
      return new Promise((res, rej) => {
        const r = indexedDB.open('tongtong', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
    },
    async get(k) {
      try { const db = await this.open(); return await new Promise(res => { const t = db.transaction('kv').objectStore('kv').get(k); t.onsuccess = () => res(t.result); t.onerror = () => res(null); }); }
      catch (e) { return null; }
    },
    async set(k, v) {
      try { const db = await this.open(); await new Promise(res => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = res; }); }
      catch (e) { /* 저장 못 해도 다음에 다시 받으면 됨 */ }
    },
    async del(k) {
      try { const db = await this.open(); await new Promise(res => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = res; t.onerror = res; }); }
      catch (e) { /* 없으면 그만 */ }
    },
  };
  // 보관한 문항 묶음이 온전한지(판 번호만 맞고 문항이 비어 있으면 다시 받는다, 2026-12-10)
  const goodBank = b => !!b && Array.isArray(b.items) && b.items.length > 0 && b.items.every(q => q && q.id) && !!b.figs && typeof b.figs === 'object';

  // ---------- 작은 도움 ----------
  function busy(text) { const b = $('#busy'); if (text === false) { b.hidden = true; return; } $('#busy-text').textContent = text; b.hidden = false; }
  let toastT = 0;
  function toast(text, ms) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms || 3200); }
  function dialog(html) { $('#dlg-body').innerHTML = html; $('#dlg').hidden = false; }
  $('#dlg-close').onclick = () => { $('#dlg').hidden = true; };
  $('#dlg').addEventListener('click', e => { if (e.target.id === 'dlg') $('#dlg').hidden = true; });
  const nextFrame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const kindsHtml = q => (q.kinds || []).map(k => `<span class="chip ${k === '수능' ? 'su' : k === '10월' ? 'oc' : 'gy'}">${k}</span>`).join('');
  const lvTag = l => `<span class="lv ${LVCLS[l]}">${l}</span>`;
  const IC = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;   // 단추 아이콘(index.html 맨 위 묶음)
  const md = d => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d || ''); return m ? `${+m[2]}월 ${+m[3]}일` : d; };
  const iso = t => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  const monday = d => { const t = new Date(d + 'T00:00:00'); t.setDate(t.getDate() - ((t.getDay() + 6) % 7)); return iso(t); };

  // ---------- 들어가기 ----------
  function showLogin(msg) {
    $('#login').hidden = false; $('#login-msg').textContent = msg || '';
    $('#code').value = ''; $('#whoname').value = st.who; setTimeout(() => $('#code').focus(), 50);
  }
  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault();
    st.code = $('#code').value.trim(); st.who = $('#whoname').value.trim();
    localStorage.setItem('tt_who', st.who);
    $('#login').hidden = true;
    await load();
  });
  $('#logout').onclick = () => { localStorage.removeItem('tt_code'); st.code = ''; showLogin(); };

  async function load() {
    busy('문제은행을 확인하는 중…');
    let stage = '확인';
    try {
      const v = await api({ a: 'version', code: st.code });
      if (!v.ok) { busy(false); localStorage.removeItem('tt_code'); return showLogin(v.error === 'code' ? '교사 코드가 맞지 않습니다.' : '불러오지 못했습니다: ' + (v.error || '')); }
      localStorage.setItem('tt_code', st.code);
      let cached = await idb.get('bank');
      if (!cached || cached.version !== v.version || !goodBank(cached)) {
        stage = '받기';
        busy('문제은행을 내려받는 중… (새 문항이 올라온 뒤 처음 한 번만 조금 걸립니다)');
        const b = await api({ a: 'bank', code: st.code });
        if (!b.ok) throw new Error(b.error || '문제은행을 받지 못했습니다');
        if (!goodBank(b)) throw new Error('받은 문제은행이 비어 있습니다');
        cached = { version: v.version, items: b.items, figs: b.figs };
        await idb.set('bank', cached);
      }
      stage = '화면';
      st.bank = cached; st.usage = v.usage || {}; st.updates = Array.isArray(v.updates) ? v.updates : []; st.sets = Array.isArray(v.sets) ? v.sets : [];
      await setup();
    } catch (e) {
      console.error(e);
      busy(false);
      await idb.del('bank'); localStorage.removeItem('tt_last');   // 다음에 들어올 때는 처음부터 새로 받는다
      showLogin('불러오지 못했습니다. 인터넷 연결을 확인하고 다시 들어가 주세요. (' + stage + ': ' + e.message + ')');
    }
  }

  async function setup() {
    TT.setFigs(st.bank.figs);
    // 보류(hold) 문항은 저장한 세트를 다시 열 때만 쓰고, 새로 뽑을 때는 쓰지 않는다.
    st.byId = {}; st.bank.items.forEach(q => { st.byId[q.id] = q; });
    st.pool = st.bank.items.filter(q => !q.hold);
    const now = Date.now();
    st.newIds = new Set();
    st.updates.forEach(u => { if (now - Date.parse(u.date) < 31 * 864e5) (u.newIds || []).forEach(id => st.newIds.add(id)); });
    st.pool.forEach(q => { q.isNew = st.newIds.has(q.id); });
    $('#logout').hidden = !!CFG.local;
    renderNews(); renderAreas(); renderLevels();
    await Promise.all(['#fm', '#fq', '#fe'].map(s => frameDoc($(s))));
    busy(false);
    // 지난번 시험지 다시 펴기. 기록이 이상하면 버리고 빈 화면으로 시작한다(들어가기를 막지 않게).
    try {
      const last = JSON.parse(localStorage.getItem('tt_last') || 'null');
      if (last && Array.isArray(last.ids) && last.ids.length && last.ids.every(id => st.byId[id])) {
        if (FORMATS[last.n]) {                      // 20·25문항일 때만 형식을 바꾼다(저장 세트는 12문항 등도 있음)
          setFormat(last.n, true);
          if (Array.isArray(last.area) && last.area.length === 6) { st.area = last.area; renderAreas(); }
        }
        $('#year').value = last.year || $('#year').value; $('#o-notag').checked = !!last.notag;
        st.items = last.ids.map(id => st.byId[id]);
        await typeset(false);
      }
    } catch (e) { console.error(e); localStorage.removeItem('tt_last'); st.items = []; busy(false); }
    route();
  }

  // ---------- 대문(2026-12-16 선생님 요청): 주소 끝 #sci·#soc가 과목, 없으면 대문 ----------
  // 지금 문항·회차는 모두 통합과학. 통합사회는 문항이 들어오면 회차·세트에 과목을 붙여 나눈다(옛 기록 = 통합과학).
  const SUBJ = { sci: '통합과학', soc: '통합사회' }, TITLE = document.title;
  function whoText(s) {
    if (window.DEMO) return s === 'sci' ? `시연 화면 · 가상 문항 ${st.pool.length}개` : s === 'soc' ? '시연 화면 · 문항 준비 중' : '인성고 · 시연 화면';
    const w = st.who ? st.who + ' 선생님' : '';
    if (!s) return '인성고' + (w ? ' · ' + w : '');
    return (w ? w + ' · ' : '') + (s === 'sci' ? `문제은행 ${st.pool.length}문항` : '문항 준비 중');
  }
  function renderHub() {
    const u = newsUpdate(), last = st.sets[0];
    $('#hub-sci').innerHTML =
      `<div class="hstat"><span class="k">문제은행</span><span><b>${st.pool.length}문항</b>${u ? `<span class="hpill new">새 문항 ${u.newIds.length}개</span>` : ''}</span></div>` +
      `<div class="hstat"><span class="k">시험 형식</span><span>20문항 2027 수능형 · 25문항 2028 수능형</span></div>` +
      `<div class="hstat"><span class="k">최근 시험지</span><span>${last ? `${md(last.date)} · ${esc(last.name || '이름 없음')}` : '아직 없음'}</span></div>`;
  }
  function route() {
    if (!st.bank) return;                                   // 교사 코드를 넣기 전에는 그대로
    const h = location.hash.slice(1), s = SUBJ[h] ? h : '';
    st.subj = s;
    $('#top').classList.toggle('sci', s === 'sci'); $('#top').classList.toggle('soc', s === 'soc');
    $('#go-home').hidden = !s; $('#hub').hidden = !!s; $('#views').hidden = !s;
    const c = $('#subj'); c.hidden = !s; c.className = 'subj ' + s; c.textContent = SUBJ[s] || '';
    document.title = TITLE + (s ? ' · ' + SUBJ[s] : '');
    $('#who').textContent = whoText(s);
    if (s === 'sci') renderNews(); else $('#news').hidden = true;
    if (!s) { $('#wrap').hidden = true; $('#rv').hidden = true; $('#soc-empty').hidden = true; renderHub(); window.scrollTo(0, 0); return; }
    showView('make');
  }
  window.addEventListener('hashchange', route);
  $('#go-home').onclick = () => { location.hash = ''; };

  // ---------- 새 문항 소식 ----------
  function newsUpdate() {   // 한 달 안에 올라온 가장 최근 새 문항 소식(없으면 null)
    const u = st.updates.filter(x => (x.newIds || []).length).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    return u && Date.now() - Date.parse(u.date) <= 31 * 864e5 ? u : null;
  }
  function renderNews() {
    const u = newsUpdate(), b = $('#news');
    if (!u) { b.hidden = true; return; }
    const seen = localStorage.getItem('tt_seen') === u.date;
    b.innerHTML = `${IC('bell')}${seen ? '' : '<b>'}새 문항 ${u.newIds.length}개${seen ? '' : '</b>'}<span class="nd"> · ${md(u.date)} 업데이트</span>`;
    b.hidden = false;
    b.onclick = () => {
      localStorage.setItem('tt_seen', u.date); renderNews();
      const rows = u.newIds.map(id => st.byId[id]).filter(Boolean).map(q =>
        `<tr><td>${lvTag(q.level)}</td><td>${SHORT[q.area]}</td><td>${q.subject}</td><td>${esc(q.title)} <div>${kindsHtml(q)}</div></td></tr>`).join('');
      dialog(`<h2>새 문항 ${u.newIds.length}개 · ${md(u.date)}</h2>${u.note ? `<p class="muted">${esc(u.note)}</p>` : ''}` +
        `<p class="muted">'새로 들어온 문항 먼저'를 켜 두면 뽑을 때 이 문항들이 먼저 들어갑니다. 목록에는 <span class="new">새</span> 표시가 붙습니다.</p>` +
        `<table><thead><tr><th>난이도</th><th>영역</th><th>과목</th><th>문항</th></tr></thead><tbody>${rows}</tbody></table>`);
    };
  }

  // ---------- 왼쪽 조건 ----------
  function setFormat(n, quiet) {
    st.n = n; $('#f' + n).checked = true;
    st.area = FORMATS[n].area.slice();
    renderAreas(); renderLevels();
    if (!quiet && st.items.length && st.items.length !== n) $('#draw-msg').textContent = `${n}문항으로 바꿨습니다. '무작위로 뽑기'를 누르면 새 세트가 나옵니다.`;
  }
  document.querySelectorAll('input[name=fmt]').forEach(r => r.addEventListener('change', () => setFormat(+r.value)));

  function renderAreas() {
    const have = {}; st.pool.forEach(q => { have[q.area] = (have[q.area] || 0) + 1; });
    $('#areas').innerHTML = AREAS.map((a, i) => {
      const h = have[a] || 0, need = st.area[i];
      const cls = need > h ? 'over' : (need && h <= need * 2 ? 'warn' : '');
      const note = need > h ? ' · 모자람' : (cls === 'warn' ? ' · 부족' : '');
      return `<div class="ar ${cls}" title="${cls === 'warn' ? '문항이 적어 뽑을 때마다 같은 문항이 나오기 쉽습니다' : ''}"><div>${a}</div>` +
        `<div class="step"><button data-i="${i}" data-d="-1" aria-label="${a} 줄이기">−</button><b>${need}</b><button data-i="${i}" data-d="1" aria-label="${a} 늘리기">+</button></div>` +
        `<div class="muted">은행 ${h}개${note}</div></div>`;
    }).join('');
    const s = st.area.reduce((x, y) => x + y, 0);
    const el = $('#area-sum'); el.textContent = `(합 ${s} / ${st.n})`; el.classList.toggle('bad', s !== st.n);
    $('#draw').disabled = s !== st.n || !st.pool.length;
    $('#draw').title = s !== st.n ? `영역별 문항 수의 합을 ${st.n}으로 맞춰 주세요` : '';
  }
  $('#areas').addEventListener('click', e => {
    const b = e.target.closest('button[data-i]'); if (!b) return;
    const i = +b.dataset.i; st.area[i] = Math.max(0, Math.min(st.n, st.area[i] + +b.dataset.d)); renderAreas();
  });

  function renderLevels() {
    const L = FORMATS[st.n].level;
    const pt = st.n === 25 ? { '하': '1.5점', '중': '2점', '상': '2.5점' } : { '하': '2점', '중': '2·3점', '상': '3점' };
    $('#lvbar').innerHTML = ['하', '중', '상'].map(l => `<div style="flex:${L[l]}">${l} ${L[l]} · ${pt[l]}</div>`).join('');
    $('#lvnote').textContent = (st.n === 25 ? '평가원 2028 예시처럼 1.5점 8 · 2점 9 · 2.5점 8 (50점, 40분)'
      : '2027 수능처럼 2점 10 · 3점 10 (50점). 상과 뒤쪽 중 문항이 3점') + `. 상 ${L['상']}개 가운데 킬러 ${FORMATS[st.n].killer || 0}개가 늘 들어가 맨 뒤 번호에 놓입니다.`;
  }

  const opts = () => ({ avoidUsed: $('#o-used').checked, preferNew: $('#o-new').checked, usage: st.usage, seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0 });

  // 같은 날·같은 주(·최근 2주)에 쓴 문항 빼기(2026-12-14, 아침 자습·수업 겹침 막기).
  // 기준은 내가 연 회차·저장한 세트(이름을 안 썼으면 학교 전체 세트). 같은 날은 원문항(조각 원 출처)까지 뺀다.
  // 빼고 나서 어느 영역이 모자라면 느슨한 조건부터 하나씩 푼다(2주 → 같은 주 → 같은 날 → 없음).
  function overlapPool(need, kWant) {
    const today = iso(new Date()), mon = monday(today), d14 = new Date(); d14.setDate(d14.getDate() - 13);
    const from14 = iso(d14);
    const mine = st.sets.filter(s => (st.who ? s.who === st.who : true) && Array.isArray(s.ids));
    const rules = { day: s => s.date === today, week: s => s.date >= mon && s.date <= today, '2w': s => s.date >= from14 && s.date <= today };
    const label = { day: '같은 날', week: '같은 주', '2w': '최근 2주' };
    const useDay = $('#o-day').checked, use2w = $('#o-2w').checked;
    const tiers = [];
    if (useDay && use2w) tiers.push(['day', 'week', '2w']);
    if (useDay) tiers.push(['day', 'week'], ['day']);
    else if (use2w) tiers.push(['2w']);
    tiers.push([]);
    const have = pool => AREAS.map(a => pool.filter(q => q.area === a).length);
    for (let k = 0; k < tiers.length; k++) {
      const t = tiers[k], ids = new Set(), org = new Set();
      mine.forEach(s => {
        if (!t.some(r => rules[r](s))) return;
        s.ids.forEach(id => { ids.add(id); if (rules.day(s) && st.byId[id]) (st.byId[id].origins || []).forEach(o => org.add(o)); });
      });
      const pool = st.pool.filter(q => !ids.has(q.id) && !(q.origins || []).some(o => org.has(o)));
      const h = have(pool);
      if (k === tiers.length - 1 || need.every((n, i) => h[i] >= n)) {
        const cut = st.pool.length - pool.length;
        const freed = tiers[0].filter(r => !t.includes(r)).map(r => label[r]);
        let note = '';
        if (cut) note = `${t.map(r => label[r]).join('·')}에 쓴 문항 ${cut}개를 빼고 뽑았습니다.`;
        if (freed.length) note += ` 문항이 모자라 '${freed.join('·')}' 조건은 풀었습니다.`;
        return addKillers({ pool, note: note.trim() }, need, kWant || 0);
      }
    }
    return { pool: st.pool, note: '' };
  }

  // 뽑을 때마다 킬러 3개가 꼭 들어가게(2026-12-18 선생님: "문항을 앱에서 뽑을때 항상 킬러가 3문항씩").
  // 같은 날·같은 주에 쓴 문항을 빼서 킬러가 모자라면, 빠진 킬러 가운데 오늘 안 쓴 것·덜 쓴 것부터
  // (킬러가 없는 영역 먼저) 다시 후보에 넣는다. 킬러가 아닌 문항은 그대로 뺀다.
  function addKillers(op, need, want) {
    if (!want) return op;
    const ok = q => q.killer && need[AREAS.indexOf(q.area)] > 0;
    const inPool = new Set(op.pool.map(q => q.id));
    const covered = new Set(op.pool.filter(ok).map(q => q.area));
    let have = op.pool.filter(ok).length;
    const wantAreas = Math.min(want, new Set(st.pool.filter(ok).map(q => q.area)).size);
    if (have >= want && covered.size >= wantAreas) return op;
    const today = iso(new Date()), usedToday = new Set();
    st.sets.forEach(s => { if (s.date === today && Array.isArray(s.ids) && (st.who ? s.who === st.who : true)) s.ids.forEach(id => usedToday.add(id)); });
    const extra = st.pool.filter(q => ok(q) && !inPool.has(q.id))
      .sort((a, b) => (usedToday.has(a.id) - usedToday.has(b.id)) || ((st.usage[a.id] || 0) - (st.usage[b.id] || 0)));
    const add = [];
    for (const q of extra) { if (covered.size >= wantAreas) break; if (!covered.has(q.area)) { add.push(q); covered.add(q.area); have++; } }
    for (const q of extra) { if (have >= want) break; if (!add.includes(q)) { add.push(q); have++; } }
    if (!add.length) return op;
    return { pool: op.pool.concat(add), note: `${op.note ? op.note + ' ' : ''}킬러가 모자라 최근에 쓴 킬러 ${add.length}개를 다시 후보에 넣었습니다.` };
  }

  $('#draw').onclick = async () => {
    const f = FORMATS[st.n];
    const op = overlapPool(st.area, f.killer || 0);
    const r = PICK.choose(op.pool, st.area, f.level, opts());
    st.items = r.items;
    const notes = op.note ? [op.note] : [];
    r.short.forEach(s => notes.push(`${s.area}: 은행에 ${s.have}개뿐이라 ${s.have}개만 넣었습니다.`));
    if (r.killer < (f.killer || 0)) notes.push(`킬러 문항이 모자라 ${r.killer}개만 넣었습니다(회차마다 ${f.killer}개).`);
    const lv = { '하': 0, '중': 0, '상': 0 }; st.items.forEach(q => { lv[q.level]++; });
    const off = ['하', '중', '상'].filter(l => lv[l] !== f.level[l]);
    if (off.length) notes.push(`난이도를 정확히 맞추지 못했습니다: ${['하', '중', '상'].map(l => `${l} ${lv[l]}/${f.level[l]}`).join(' · ')} (영역별 문항이 모자람)`);
    $('#draw-msg').textContent = notes.join(' ');
    await typeset(true);
    showTab('list');
  };

  $('#o-notag').addEventListener('change', () => { if (st.items.length) typeset(false); });
  $('#year').addEventListener('change', () => { if (st.items.length) typeset(false); });

  // ---------- 조판 ----------
  function frameDoc(f) {
    return new Promise(res => {
      if (f.dataset.ready) return res(f.contentDocument);
      f.addEventListener('load', () => { f.dataset.ready = '1'; res(f.contentDocument); }, { once: true });
      f.src = 'paper.html?v=6877075a';
    });
  }

  // 시험지 짜기는 한 번에 하나씩(재기용 문서를 같이 쓰므로 겹치면 안 됨)
  let typesetChain = Promise.resolve();
  function typeset(reorder) {
    typesetChain = typesetChain.then(() => typesetOnce(reorder), () => typesetOnce(reorder));
    return typesetChain;
  }

  async function typesetOnce(reorder) {
    if (!st.items.length) return;
    busy('시험지를 짜는 중…');
    await nextFrame();
    try {
      const doc = await frameDoc($('#fm'));
      const tag = !$('#o-notag').checked, year = $('#year').value.trim() || '2026학년도';
      if (reorder) {                                  // 높이를 한 번 재고, 순서를 바꿔 가며 쪽 수가 가장 적은 순서를 찾는다
        const order = { '하': 0, '중': 1, '상': 2 };
        const base = st.items.slice().sort((a, b) => order[a.level] - order[b.level]);
        const p0 = TT.assignPoints(base);
        const m = await TT.measure(doc, TT.questionBlocks(base, p0, tag), TT.head(year, '문제지', { note: TT.scoreNote(p0) }));
        const idx = new Map(base.map((q, i) => [q.id, i]));
        const cap = TT.FIRST_CAP - m.headMm;
        const sim = seq => {
          const ix = seq.map(q => idx.get(q.id)).concat([base.length]);
          const H = {}; Object.keys(m.heights).forEach(fs => { H[fs] = ix.map(k => m.heights[fs][k]); });
          const M = ix.map(k => m.margins[k]);
          return TT.packScore(TT.pack(H, M, cap, true), H, M, cap);
        };
        st.items = PICK.bestOrder(st.items, sim, { seed: opts().seed, tries: 1200 });
      }
      st.points = TT.assignPoints(st.items);
      const qb = TT.questionBlocks(st.items, st.points, tag);
      const hq = TT.head(year, '문제지', { note: TT.scoreNote(st.points) });
      const mq = await TT.measure(doc, qb, hq);
      const pq = TT.pack(mq.heights, mq.margins, TT.FIRST_CAP - mq.headMm, true);
      const eb = TT.explBlocks(st.items, st.points);
      const he = TT.head(year, '정답 및 해설', { gyo: false, idrow: false }) + TT.ansGrid(st.items, st.points);
      const me = await TT.measure(doc, eb, he);
      const pe = TT.pack(me.heights, me.margins, TT.FIRST_CAP - me.headMm, false);
      st.docs = { q: { pages: pq, pageOf: TT.pageOf(pq) }, e: { pages: pe, pageOf: TT.pageOf(pe) } };
      await fill($('#fq'), TT.sheets(pq, qb, hq));
      await fill($('#fe'), TT.sheets(pe, eb, he));
      localStorage.setItem('tt_last', JSON.stringify({ n: st.items.length, ids: st.items.map(q => q.id), area: st.area, year, notag: !tag }));
      renderList(); renderMini(); renderNav();
      ['#save', '#reorder', '#print-q', '#print-e', '#open-round'].forEach(s => { $(s).disabled = false; });
    } catch (e) {
      console.error(e); toast('시험지를 짜다가 문제가 생겼습니다: ' + e.message, 6000);
    }
    busy(false);
  }

  async function fill(f, html) {
    const doc = await frameDoc(f);
    doc.body.className = 'preview';
    doc.body.innerHTML = html;
    await TT.ready(doc);
    fitZoom(f);
  }

  function fitZoom(f) {
    const doc = f.contentDocument; if (!doc || !doc.body) return;
    const w = f.clientWidth || f.parentElement.clientWidth, h = f.clientHeight || f.parentElement.clientHeight;
    if (!w || !h) return;
    const PW = 793.7, PH = 1122.5;
    let z = Math.min((w - 36) / (2 * PW), (h - 24) / PH);
    if (z < 0.3) z = Math.min((w - 24) / PW, 1);
    doc.body.style.setProperty('--z', Math.max(0.15, z).toFixed(4));
  }
  window.addEventListener('resize', () => { fitZoom($('#fq')); fitZoom($('#fe')); });

  // ---------- 오른쪽: 목록·미리보기 ----------
  function renderList() {
    const items = st.items, pts = st.points;
    $('#empty').hidden = items.length > 0;
    const ans = [0, 0, 0, 0, 0]; const sj = {}; items.forEach(q => { ans[q.ans - 1]++; sj[q.subject] = (sj[q.subject] || 0) + 1; });
    const tot = +pts.reduce((a, b) => a + b, 0).toFixed(2);
    $('#sum').innerHTML = items.length ? [
      `정답 분포 <b>${ans.map((c, i) => NUM[i] + c).join(' ')}</b>`,
      `과목 <b>물 ${sj['물리'] || 0} · 화 ${sj['화학'] || 0} · 생 ${sj['생명'] || 0} · 지 ${sj['지구'] || 0}</b>`,
      `배점 합 <b>${tot}점</b>`,
      `<b>${items.length}문항</b> ${TT.scoreScheme(items.length) === '2028' ? '2028 수능형' : TT.scoreScheme(items.length) === '2027' ? '2027 수능형' : ''}`,
    ].map(t => `<div class="card">${t}</div>`).join('') : '';
    $('#rows').innerHTML = items.map((q, i) => {
      const used = st.usage[q.id] ? `<span class="muted" title="우리 학교 세트에 쓰인 횟수"> · ${st.usage[q.id]}번 씀</span>` : '';
      return `<tr data-id="${q.id}"><td class="n">${i + 1}</td><td>${lvTag(q.level)}</td><td class="pt">${+pts[i]}</td><td>${SHORT[q.area]}</td><td>${q.subject}</td>` +
        `<td class="tt">${esc(q.title)}${q.killer ? '<span class="new" title="킬러(상 가운데 최고난도). ↻로 바꾸면 같은 영역의 킬러로 바뀝니다.">킬러</span>' : ''}${q.isNew ? '<span class="new">새</span>' : ''}${holdTag(q)}${used}<div>${kindsHtml(q)}</div></td>` +
        `<td class="an">${NUM[q.ans - 1]}</td><td><button class="sw" data-re="${i}" title="이 문항만 다시 뽑기" aria-label="${i + 1}번 다시 뽑기">↻</button></td></tr>`;
    }).join('');
    const d = st.docs;
    $('#pages').textContent = d ? `문제지 ${d.q.pages.length}쪽 · 해설 ${d.e.pages.length}쪽` : '';
  }

  function holdTag(q) {
    return q.hold ? '<span class="hold" title="지금은 쓰지 않는 예전 판(보류)입니다. 새로 뽑을 때는 나오지 않습니다. ↻로 바꿀 수 있습니다.">보류</span>' : '';
  }

  function renderMini() {
    const po = st.docs ? st.docs.q.pageOf : {};
    $('#mini').innerHTML = st.items.map((q, i) =>
      `<li data-p="${po[i] || 1}" data-i="${i}">${lvTag(q.level)}<b>${i + 1}</b><span class="t" title="${esc(q.title)}">${esc(q.title)}</span>${holdTag(q)}` +
      `<button class="sw" data-re="${i}" title="이 문항만 다시 뽑기" aria-label="${i + 1}번 다시 뽑기">↻</button></li>`).join('');
  }

  function renderNav() {
    if (!st.docs) { $('#pnav').innerHTML = ''; return; }
    const n = st.docs[st.kind].pages.length;
    let h = '';
    for (let p = 1; p <= n; p += 2) h += `<button data-go="${p}" class="${p === st.page || p + 1 === st.page ? 'on' : ''}">${p}${p + 1 <= n ? '–' + (p + 1) : ''}쪽</button>`;
    h += `<span class="muted">&nbsp;${st.kind === 'q' ? '문제지' : '정답·해설'} ${n}쪽 · 인쇄하면 이대로 나옵니다</span>`;
    $('#pnav').innerHTML = h;
  }
  $('#pnav').addEventListener('click', e => { const b = e.target.closest('button[data-go]'); if (b) go(+b.dataset.go); });

  function go(p) {
    const f = st.kind === 'q' ? $('#fq') : $('#fe');
    const s = f.contentDocument && f.contentDocument.querySelector(`.sheet[data-page="${p}"]`);
    if (s) s.scrollIntoView({ block: 'start' });
    st.page = p; renderNav();
  }

  function showTab(t) {
    st.tab = t;
    ['list', 'q', 'e'].forEach(x => $('#t-' + x).classList.toggle('on', x === t));
    $('#p-list').classList.toggle('on', t === 'list');
    $('#p-pv').classList.toggle('on', t !== 'list');
    $('#wrap').classList.toggle('pv', t !== 'list');
    if (t !== 'list') {
      st.kind = t; st.page = 1;
      $('#fq').hidden = t !== 'q'; $('#fe').hidden = t !== 'e';
      document.querySelector('.pvbox').classList.toggle('wide', t === 'e');
      requestAnimationFrame(() => { fitZoom($('#fq')); fitZoom($('#fe')); renderNav(); });
    }
  }
  document.querySelectorAll('.tabs button[data-tab]').forEach(b => { b.onclick = () => showTab(b.dataset.tab); });
  $('#open-side').onclick = () => showTab('list');

  $('#mini').addEventListener('click', e => {
    if (e.target.closest('[data-re]')) return;
    const li = e.target.closest('li'); if (!li) return;
    document.querySelectorAll('#mini li').forEach(x => x.classList.toggle('on', x === li));
    go(+li.dataset.p);
  });

  // ↻ 한 문항만 다시 뽑기
  document.addEventListener('click', async e => {
    const b = e.target.closest('button[data-re]'); if (!b) return;
    const i = +b.dataset.re;
    const lvNeed = FORMATS[st.items.length] ? FORMATS[st.items.length].level : FORMATS[25].level;
    let q = PICK.replaceOne(overlapPool(AREAS.map(a => (a === st.items[i].area ? 1 : 0))).pool, st.items, i, lvNeed, opts());
    // 킬러는 킬러로만 바꾼다. 이번 주에 쓴 것을 빼서 남은 킬러가 없으면 쓴 킬러에서라도 고른다(킬러 3개 유지).
    let reused = false;
    if (!q && st.items[i].killer) { q = PICK.replaceOne(st.pool, st.items, i, lvNeed, opts()); reused = !!q; }
    if (!q) return toast(st.items[i].killer ? '같은 영역에 바꿀 킬러 문항이 더 없습니다.' : '같은 영역에 바꿀 문항이 더 없습니다.');
    const old = st.items[i];
    st.items[i] = q;
    await typeset(true);
    toast(`'${plain(old.title)}' → '${plain(q.title)}'(으)로 바꿨습니다.${reused ? ' (이번 주에 이미 쓴 킬러에서 골랐습니다)' : ''}`);
    const row = document.querySelector(`#rows tr[data-id="${q.id}"]`);
    if (row) { row.classList.add('flash'); row.scrollIntoView({ block: 'nearest' }); setTimeout(() => row.classList.remove('flash'), 1600); }
  });

  $('#reorder').onclick = () => typeset(true);

  // ---------- 저장·인쇄 ----------
  function openSave(after) {   // after: 저장한 뒤 바로 인쇄할 쪽('q'·'e', 인쇄 전 확인에서 옴)
    const d = new Date(); const def = `통통 ${st.items.length}문항 ${d.getMonth() + 1}월 ${d.getDate()}일`;
    dialog(`<h2>세트 저장</h2><p class="muted">우리 학교 세트 기록에 남습니다. 다음에 '이미 쓴 문항은 뒤로'로 뽑을 때 이 문항들은 덜 나오고, '저장한 세트'에서 같은 시험지를 다시 열 수 있습니다.</p>` +
      `<label>세트 이름<input id="setname" value="${esc(def)}" maxlength="40"></label><div><button class="btn pri" id="setsave">저장</button></div>`);
    $('#setname').focus(); $('#setname').select();
    $('#setsave').onclick = async () => {
      const name = $('#setname').value.trim() || def;
      busy('저장하는 중…');
      try {
        const r = await api({ a: 'saveSet', code: st.code, who: st.who, name, ids: st.items.map(q => q.id), points: st.points, year: $('#year').value.trim() });
        if (!r.ok) throw new Error(r.error || '');
        st.items.forEach(q => { st.usage[q.id] = (st.usage[q.id] || 0) + 1; });
        st.sets.unshift({ date: iso(new Date()), name, who: st.who, n: st.items.length, ids: st.items.map(q => q.id) });
        $('#dlg').hidden = true; renderList(); toast('세트를 저장했습니다.');
        if (after) doPrint(after);
      } catch (e) { toast('저장하지 못했습니다: ' + e.message, 6000); }
      busy(false);
    };
  }
  $('#save').onclick = () => openSave();

  $('#sets').onclick = () => {
    if (!st.sets.length) return dialog('<h2>저장한 세트</h2><p class="muted">아직 저장한 세트가 없습니다. 시험지를 뽑은 뒤 <b>세트 저장</b>을 누르면 여기에 모입니다.</p>');
    dialog('<h2>저장한 세트</h2><p class="muted">누르면 그 시험지를 그대로(같은 문항·같은 순서) 다시 엽니다.</p>' +
      '<table><thead><tr><th>날짜</th><th>이름</th><th>선생님</th><th>문항</th></tr></thead><tbody>' +
      st.sets.map((s, i) => `<tr class="click" data-set="${i}"><td>${esc(s.date)}</td><td>${esc(s.name)}</td><td>${esc(s.who || '')}</td><td>${s.n || (s.ids || []).length}</td></tr>`).join('') +
      '</tbody></table>');
    $('#dlg-body').onclick = async e => {
      const tr = e.target.closest('tr[data-set]'); if (!tr) return;
      const s = st.sets[+tr.dataset.set];
      const items = (s.ids || []).map(id => st.byId[id]).filter(Boolean);
      if (!items.length) return toast('이 세트의 문항이 지금 문제은행에 없습니다.');
      $('#dlg').hidden = true; $('#dlg-body').onclick = null;
      if (FORMATS[items.length]) setFormat(items.length, true);
      st.items = items; await typeset(false); showTab('list');
      const msg = [];
      if (items.length < (s.ids || []).length) msg.push(`${(s.ids || []).length - items.length}문항은 문제은행에서 빠져서 뺐습니다.`);
      const nh = items.filter(q => q.hold).length;
      if (nh) msg.push(`${nh}문항은 지금은 쓰지 않는 예전 판(보류)입니다. 그대로 써도 되고, ↻로 바꿀 수 있습니다.`);
      if (msg.length) toast(msg.join(' '), 7000);
    };
  };

  async function doPrint(k) {
    showTab(k);
    await nextFrame();
    const f = k === 'q' ? $('#fq') : $('#fe');
    toast("인쇄 창의 '대상'에서 'PDF로 저장'을 고르면 PDF 파일로 받을 수 있습니다.", 6000);
    f.contentWindow.focus();
    f.contentWindow.print();
  }
  // 인쇄 전 확인(2026-12-16 선생님 요청): 같은 날 다음 시험지에서 이 문항이 빠지려면 세트 저장·회차로 열기로 기록돼 있어야 한다.
  // 기록이 없는 시험지를 인쇄하려 하면 알려 준다. '그냥 인쇄'를 고른 시험지는 다시 묻지 않는다(문제지 → 해설 인쇄).
  const idKey = items => items.map(q => q.id).sort().join(',');
  const recorded = () => { const k = idKey(st.items); return st.sets.some(s => Array.isArray(s.ids) && s.ids.slice().sort().join(',') === k); };
  let printOk = '';
  function printCheck(k) {
    if (!st.items.length || recorded() || printOk === idKey(st.items)) return doPrint(k);
    dialog(`<h2>아직 기록하지 않은 시험지예요</h2><p>이 시험지는 <b>세트 저장</b>이나 <b>회차로 열기</b>를 하지 않았습니다. 인쇄만 하면 오늘 다음 시험지(예: 아침 자습 → 수업)를 뽑을 때 ` +
      `이 문항들이 <b>빠지지 않아 겹칠 수 있습니다</b>.</p><p class="muted">학생 앱으로 답을 받으려면 회차로 열기(세트 기록에도 함께 남음), 종이로만 풀면 세트 저장을 해 두세요.</p>` +
      `<div class="row"><button class="btn" id="pc-just">그냥 인쇄</button><span class="sp"></span><button class="btn" id="pc-round">${IC('send')}회차로 열기</button><button class="btn pri" id="pc-save">${IC('save')}저장하고 인쇄</button></div>`);
    $('#pc-just').onclick = () => { printOk = idKey(st.items); $('#dlg').hidden = true; doPrint(k); };
    $('#pc-round').onclick = () => { $('#dlg').hidden = true; $('#open-round').onclick(); };
    $('#pc-save').onclick = () => openSave(k);
  }
  $('#print-q').onclick = () => printCheck('q');
  $('#print-e').onclick = () => printCheck('e');

  // ---------- 회차로 열기(학생 답안 앱, 2026-12-14) ----------
  const BANS = Array.from({ length: 9 }, (_, i) => i + 1);  // 우리 학교 3학년은 9반까지(2026-12-15 선생님)
  $('#open-round').onclick = () => {
    const n = st.items.length, rc = localStorage.getItem('tt_rc') || '';
    const last = (localStorage.getItem('tt_bans') || '').split(',').map(Number).filter(Boolean);
    const kind0 = new Date().getHours() < 9 ? '아침 자습' : '수업';
    const holds = st.items.filter(q => q.hold).length;
    dialog(`<h2>회차로 열기</h2><p class="muted">이 시험지(${n}문항)를 회차로 열면 고른 반 학생의 <b>답안 앱</b>에 바로 뜹니다. 학생은 종이 시험지에 풀고 폰·패드로 답을 냅니다. ` +
      `제출하면 점수와 틀린 번호가 바로 보이고, <b>정답은 선생님이 회차를 닫은 뒤</b> 보입니다. 세트 기록에도 함께 남습니다(따로 세트 저장을 하지 않아도 됨).</p>` +
      `<div class="ofield"><b>용도</b>${['수업', '아침 자습'].map(k => `<label class="rb"><input type="radio" name="rkind" value="${k}"${k === kind0 ? ' checked' : ''}> ${k}</label>`).join('')}<span class="muted">이름표일 뿐, 문항 고르는 방법은 같습니다</span></div>` +
      `<div class="ofield"><b>대상 반</b><div class="bans">${BANS.map(b => `<label class="rb"><input type="checkbox" name="rban" value="${b}"${last.includes(b) ? ' checked' : ''}> ${b}반</label>`).join('')}</div></div>` +
      `<label>회차 이름 <span class="muted">(비우면 '7회차 수업'처럼 붙음)</span><input id="rname" maxlength="40"></label>` +
      (rc ? '' : `<label>결과 코드 <span class="muted">(학생 이름·점수를 보는 코드. 처음 한 번만, 시트 '설정' 탭에 있음)</span><input id="rrc" autocomplete="off"></label>`) +
      (holds ? `<p class="msg">보류 문항이 ${holds}개 들어 있습니다. 그대로 열어도 되지만 ↻로 바꾸는 것이 좋습니다.</p>` : '') +
      `<div class="row"><span class="sp"></span><button class="btn pri" id="ropen">회차 열기</button></div>`);
    $('#ropen').onclick = async () => {
      const bans = [...document.querySelectorAll('input[name=rban]:checked')].map(x => +x.value);
      const kind = (document.querySelector('input[name=rkind]:checked') || {}).value || '수업';
      if (!bans.length) return toast('대상 반을 하나 이상 골라 주세요.');
      const code2 = rc || ($('#rrc') ? $('#rrc').value.trim() : '');
      if (!code2) return toast('결과 코드를 넣어 주세요.');
      busy('회차를 여는 중…');
      try {
        const ids = st.items.map(q => q.id);
        const r = await api({ a: 'openRound', code: st.code, rc: code2, who: st.who, kind, bans, name: $('#rname').value.trim(), ids,
          ans: st.items.map(q => q.ans), points: st.points, areas: st.items.map(q => q.area), levels: st.items.map(q => q.level),
          titles: st.items.map(q => plain(q.title)), year: $('#year').value.trim() });
        if (!r.ok) {
          if (r.error === 'rc') { localStorage.removeItem('tt_rc'); throw new Error('결과 코드가 맞지 않습니다'); }
          throw new Error(r.error || '');
        }
        localStorage.setItem('tt_rc', code2); localStorage.setItem('tt_bans', bans.join(','));
        localStorage.setItem('tt_ban', bans[0]);
        st.items.forEach(q => { st.usage[q.id] = (st.usage[q.id] || 0) + 1; });
        st.sets.unshift({ date: iso(new Date()), name: r.name, who: st.who, n: ids.length, ids });
        if (window.RES) window.RES.reset();
        renderList();
        dialog(`<h2>회차를 열었습니다</h2><p>${bans.join(', ')}반 학생의 답안 앱에 <b>${esc(r.name)}</b>이(가) 떴습니다.</p>` +
          `<p class="muted">학생들이 다 내면 <b>회차 결과</b>에서 '회차 닫기'를 눌러 주세요. 닫아야 학생에게 정답이 보입니다. 학생 앱 주소와 QR은 <b>학생 명단</b>에 있습니다.</p>` +
          `<div class="row"><span class="sp"></span><button class="btn pri" id="go-res">회차 결과 보기</button></div>`);
        $('#go-res').onclick = () => { $('#dlg').hidden = true; showView('result'); };
      } catch (e) { toast('회차를 열지 못했습니다: ' + e.message, 6000); }
      busy(false);
    };
  };

  // ---------- 위쪽 메뉴: 시험지 만들기 ↔ 학생 답안 결과 ----------
  function showView(v) {
    document.querySelectorAll('#views button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
    const soc = st.subj === 'soc';   // 통합사회는 아직 문항이 없어 안내만
    $('#wrap').hidden = v !== 'make' || soc; $('#soc-empty').hidden = v !== 'make' || !soc; $('#rv').hidden = v === 'make';
    if (v === 'make') { if (!soc) requestAnimationFrame(() => { fitZoom($('#fq')); fitZoom($('#fe')); }); }
    else window.RES.show(v);
  }
  $('#views').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) showView(b.dataset.v); });
  window.TTAPP = { api, st, toast, busy, dialog, showView };

  // ---------- 시작 ----------
  if (window.DEMO) { st.code = 'demo'; st.who = ''; load(); }   // 시연 화면: 가상 문항으로 시험지 만들기부터(web/demo.js)
  else if (CFG.local) { st.code = 'local'; load(); }
  else if (st.code) load();
  else showLogin();

  window.__tt = st;          // 점검용
})();
