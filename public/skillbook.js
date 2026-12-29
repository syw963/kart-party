// 카트 기술집: 봇이 찾아낸 기술(영상 · 누르는 버튼 · 따라 하는 차례)과 코스별 공략을 혼자 연습 화면 위에 띄움. '연습하기'를 누르면 기술 연습장(drill.js)의 그 구역으로 감
//  내용은 book/book.json (tech: 기술, courses: 코스 공략. 지도의 점은 [-x, z]라 그대로 그리면 주행 중 미니맵과 같은 쪽. 누를 때 받음), 영상 · 대표 사진은 book/<기술>.mp4 · .jpg
//  SkillBook.create(host) → { open(id), close(), isOpen(), at() }   id: 기술 이름이면 그 기술, 'courses'면 코스 공략, 없으면 목록
//  host = { track(): 고른 코스 id, name(id): 코스 이름, drill(key): 그 구역 연습 시작, pick(id): 코스 고르기, line(id): 라인을 보며 달리기, nov(): 초보모드를 켰는지, ready(): 연습장을 미리 지어 둠, closed(): 닫힘 }
(function () {
  const CSS = `
  #book { position: fixed; z-index: 50; inset: 0; display: flex; flex-direction: column; background: #14151c; outline: 0; word-break: keep-all; overflow-wrap: anywhere; }
  #book header { flex: none; display: flex; align-items: center; gap: 8px; padding: calc(10px + env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) 10px max(16px, env(safe-area-inset-left)); background: #1d1f29; }
  #book header h2 { margin: 0 auto 0 0; font-size: 18px; font-weight: 900; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  #book header button { flex: none; height: 40px; padding: 0 14px; border-radius: 999px; background: #282b38; font-size: 14px; font-weight: 800; white-space: nowrap; }
  #book header button[aria-pressed=true] { background: #ff3d8b; }
  #book header .x { width: 40px; padding: 0; font-size: 22px; line-height: 40px; }
  #book main { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 14px max(16px, env(safe-area-inset-right)) calc(18px + env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); }
  #book .in { max-width: 1000px; margin: 0 auto; }
  #book p { margin: 0; line-height: 1.55; font-size: 15px; } #book .soft { color: #a9adbd; font-size: 13px; line-height: 1.5; } #book h3 { margin: 24px 0 8px; font-size: 16px; font-weight: 900; }
  #book .bklist { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: 10px; margin-top: 12px; }
  #book .bkrow { display: grid; grid-template-columns: 116px minmax(0, 1fr); gap: 12px; align-items: center; text-align: left; background: #1d1f29; border-radius: 14px; padding: 8px 12px 8px 8px; }
  #book .bkrow img { width: 116px; height: 66px; object-fit: cover; border-radius: 9px; display: block; background: #2c2f3c; } #book .bkrow b { display: block; font-size: 16px; line-height: 1.3; } #book .bkrow em { display: block; font-style: normal; font-weight: 800; font-size: 14px; color: #ff8fbc; margin-top: 2px; } #book .bkrow small { display: block; font-size: 13px; color: #a9adbd; margin-top: 1px; }
  #book .bkbase { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr)); gap: 8px; } #book .bkbase button { text-align: left; background: #1d1f29; border-radius: 12px; padding: 11px 13px; line-height: 1.35; } #book .bkbase b { display: block; font-size: 15px; } #book .bkbase small { font-size: 13px; color: #a9adbd; }
  #book .bkone { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 20px; align-items: start; } #book .bkone > * { min-width: 0; }
  #book .bkfilm { position: relative; background: #2c2f3c; border-radius: 12px 12px 0 0; overflow: hidden; aspect-ratio: 16 / 9; } #book .bkfilm video { width: 100%; height: 100%; display: block; object-fit: cover; }
  #book .bkkeys { background: #282b38; border-radius: 0 0 12px 12px; padding: 9px 12px; } #book .bkkeys svg { width: 100%; display: block; } #book .bkkeys text { font: 12px sans-serif; fill: #c9cde0; }
  #book .bkctl { display: flex; gap: 8px; margin-top: 8px; } #book .bkctl button { height: 38px; padding: 0 16px; border-radius: 999px; background: #3a3e4e; font-size: 14px; font-weight: 800; } #book .bkctl button[aria-pressed=true] { background: #f4f5fa; color: #14151c; }
  #book .bkgain { font-size: 19px; font-weight: 900; color: #ff8fbc; margin: 0 0 2px; } #book ol { margin: 12px 0; padding-left: 1.35em; font-size: 15px; line-height: 1.5; } #book ol li { margin: 5px 0; } #book .bkhard { margin-top: 10px; font-size: 14px; } #book .bkhard b { margin-right: 6px; }
  #book .bktips { margin: 10px 0 0; font-size: 15px; line-height: 1.55; } #book .bktips dt { font-weight: 800; margin-top: 12px; } #book .bktips dd { margin: 2px 0 0; color: #d3d6e2; max-width: 46em; word-break: keep-all; }
  #book footer { flex: none; display: flex; gap: 8px; padding: 10px max(16px, env(safe-area-inset-right)) calc(10px + env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); background: #1d1f29; } #book footer[hidden] { display: none; }
  #book footer button { height: 48px; border-radius: 14px; background: #282b38; font-size: 15px; font-weight: 800; padding: 0 16px; white-space: nowrap; } #book footer .go { flex: 1; min-width: 0; background: #ff3d8b; font-size: 17px; font-weight: 900; }
  #book select { font: inherit; font-size: 16px; font-weight: 800; color: inherit; background: #282b38; border: 0; border-radius: 12px; height: 46px; padding: 0 12px; width: 100%; max-width: 340px; }
  #book .bkmap { width: 100%; height: auto; max-height: 56vh; display: block; background: #1d1f29; border-radius: 12px; } #book .bkmap text { font: 800 13px sans-serif; fill: #fff; text-anchor: middle; }
  #book .bktime { display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 0 0 10px; font-size: 15px; color: #c9cde0; } #book .bktime b { color: #f4f5fa; }
  #book .bkspot { display: grid; grid-template-columns: 26px minmax(0, 1fr) auto; gap: 9px; margin: 0 0 12px; line-height: 1.4; font-size: 15px; } #book .bkspot i { width: 25px; height: 25px; border-radius: 50%; background: #ff3d8b; font: 800 14px/25px sans-serif; text-align: center; } #book .bkspot small { display: block; color: #a9adbd; font-size: 13px; line-height: 1.5; } #book .bkspot b { color: #ff8fbc; white-space: nowrap; }
  #book .bknote { background: #22303a; border-radius: 10px; padding: 9px 12px; font-size: 14px; line-height: 1.5; margin: 4px 0 12px; }
  #book button:focus-visible, #book select:focus-visible { outline: 3px solid #ffd23a; outline-offset: 2px; }
  @media (max-width: 620px) { #book .bkone { grid-template-columns: minmax(0, 1fr); gap: 14px; } }
  @media (max-height: 440px) { #book header { padding-top: calc(6px + env(safe-area-inset-top)); padding-bottom: 6px; } #book header button { height: 36px; } #book header .x { width: 36px; line-height: 36px; } #book main { padding-top: 10px; } #book footer { padding-top: 7px; padding-bottom: calc(7px + env(safe-area-inset-bottom)); } #book footer button { height: 42px; } #book .bkmap { max-height: 62vh; } #book .bkone { grid-template-columns: minmax(0, .76fr) minmax(0, 1fr); } }
  @media (max-height: 440px) and (max-width: 620px) { #book .bkone { grid-template-columns: minmax(0, 1fr); } }`;
  const E = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'), V = () => window.__kpV || '', sec = (x, n = 1) => x.toFixed(n) + '초';
  const calm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  // 버튼 줄: 영상 1초에 30칸. 한 칸은 글자 하나 (48 + 왼 1 · 오 2 · 드리프트 4 · 브레이크 8 · 부스터 16 · 익시드 32 · 불꽃 256)
  const ROWS = [['방향', (k) => k & 3, ['', '#dfe3ee', '#9fa7bd', '#dfe3ee']], ['드리프트', (k) => k & 4, '#ffc21a'], ['부스터', (k) => k & 16, '#27b9f2'], ['불꽃', (k) => k & 256, '#8fe3ff'], ['익시드', (k) => k & 32, '#f05bd6'], ['브레이크', (k) => k & 8, '#ff6b4a']];
  function strip(svg, video, keys) {
    const K = Array.from(keys, (c) => c.charCodeAt(0) - 48), n = K.length, rows = ROWS.filter((r, i) => i < 3 || K.some(r[1])), h = rows.length * 20 + 2, x0 = 58; let head = null, w = 0;
    svg.style.height = h + 'px';
    const move = () => { if (head) head.setAttribute('x', x0 + (w - x0) * Math.min(1, video.currentTime * 30 / n)); };
    const draw = () => {
      w = svg.clientWidth; if (w < x0 + 20) return; const X = (i) => x0 + (w - x0) * i / n; let s = '';
      rows.forEach((r, q) => {
        const y = q * 20 + 2; s += `<text x="0" y="${y + 12}">${r[0]}</text><rect x="${x0}" y="${y}" width="${w - x0}" height="15" rx="3" fill="#ffffff14"/>`;
        for (let i = 0; i < n;) { const v = r[1](K[i]); let j = i; while (j < n && r[1](K[j]) === v) j++; if (v) { const a = X(i), b = Math.max(X(j), a + 3), c = q ? r[2] : r[2][v]; s += `<rect x="${a}" y="${y}" width="${b - a}" height="15" rx="3" fill="${c}"/>`; if (!q && b - a > 9) { const m = (a + b) / 2, d = v === 1 ? -1 : 1; s += `<path d="M${m + 4 * d} ${y + 7.5}l${-7 * d} -4.5v9z" fill="#2a2d37"/>`; } } i = j; }
      });
      svg.innerHTML = s + `<rect class="p" x="${x0}" y="0" width="2" height="${h}" fill="#fff"/>`; head = svg.querySelector('.p'); move();
    };
    const run = () => { move(); if (!video.paused && video.isConnected) requestAnimationFrame(run); };
    video.addEventListener('play', run); video.addEventListener('seeked', move); video.addEventListener('timeupdate', move);
    if (window.ResizeObserver) new ResizeObserver(draw).observe(svg); draw();
  }

  function create(host) {
    let D = null, busy = false, root = null, tab = 'tech', id = null, course = null, shown = false; // id: 펼친 기술 (없으면 목록), course: 공략을 보는 코스
    const $ = (s) => root.querySelector(s), wins = () => { try { return JSON.parse(localStorage.getItem('kart-drill')) || {}; } catch (e) { return {}; } }; // 연습장에서 성공한 횟수 (drill.js가 적음)
    const won = (key) => { const r = wins()[key]; return r && r.n ? '연습 성공 ' + r.n + '번' + (r.t ? ' · 최고 ' + sec(r.t, 2) : '') : ''; };
    const zones = () => (window.Drill ? window.Drill.LIST : []);
    const nov = (t) => (!host.nov || !host.nov() || (t && !['ib', 'drag', 'brake'].includes(t)) ? '' : `<p class="bknote">${t ? '초보모드에는 없는 기술이에요. 설정에서 초보모드를 끄면 쓸 수 있어요. 연습은 지금도 할 수 있어요.' : '초보모드가 켜져 있어요. 여기 적힌 것은 보통 드리프트로 달린 것이라, 초보모드에서는 드리프트가 다르게 움직여요. 끌기 · 순간 부스터 · 브레이크 드리프트는 초보모드에 없어요.'}</p>`); // 초보모드를 켠 사람에게만 보이는 안내. t: 보고 있는 기술
    function build() {
      const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
      root = document.createElement('div'); root.id = 'book'; root.tabIndex = -1; root.hidden = true; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', '카트 기술집');
      root.innerHTML = '<header><button data-b="up" aria-label="목록으로">◀ 목록</button><h2></h2><button data-b="tech">기술</button><button data-b="courses">코스 공략</button><button data-b="close" class="x" aria-label="닫기">×</button></header><main><div class="in"></div></main><footer hidden></footer>';
      document.body.appendChild(root);
      root.addEventListener('click', (e) => { const b = e.target.closest('[data-b]'); if (b) act(b.dataset.b, b.dataset.v); });
      root.addEventListener('change', (e) => { if (e.target.id === 'bkcourse') { course = e.target.value; render(); $('#bkcourse').focus({ preventScroll: true }); } });
      window.addEventListener('keydown', (e) => { if (!shown) return; e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); if (tab === 'tech' && id) act('up'); else close(); } }, true); // (떠 있는 동안에는 뒤의 대기실이 Enter로 출발하지 않게)
    }
    function act(b, v) {
      if (b === 'close') close(); else if (b === 'up') { id = null; render(); } else if (b === 'tech') { tab = 'tech'; id = null; render(); } else if (b === 'courses') { tab = 'courses'; render(); }
      else if (b === 'one') { id = v; render(); } else if (b === 'drill') { hide(); host.drill(v); } else if (b === 'pick') { close(); host.pick(v); } else if (b === 'line') { close(); host.line(v); } else if (b === 'retry') load();
      else if (b === 'step') { const i = D.tech.findIndex((t) => t.id === id); id = D.tech[(i + Number(v) + D.tech.length) % D.tech.length].id; render(); }
    }
    function load() { const box = $('main .in'); box.innerHTML = '<p>기술집을 펴는 중…</p>'; if (busy) return; busy = true; fetch('book/book.json' + V()).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((d) => { busy = false; D = d; if (shown) render(); }).catch(() => { busy = false; if (shown && !D) box.innerHTML = '<p>기술집을 받지 못했어요. 인터넷을 확인해 주세요.</p><div class="bkctl"><button data-b="retry">다시 받기</button></div>'; }); }
    function render() {
      const one = tab === 'tech' && id && D ? D.tech.find((t) => t.id === id) : null, box = $('main .in'), foot = $('footer');
      const v0 = root.querySelector('video'); if (v0) v0.pause();
      $('h2').textContent = one ? one.name : '카트 기술집'; $('[data-b=up]').hidden = !one; $('[data-b=tech]').hidden = $('[data-b=courses]').hidden = !!one;
      $('[data-b=tech]').setAttribute('aria-pressed', tab === 'tech'); $('[data-b=courses]').setAttribute('aria-pressed', tab === 'courses'); foot.hidden = true; $('main').scrollTop = 0;
      if (!D) return load();
      if (tab === 'courses') return courses(box, foot);
      if (one) return detail(one, box, foot);
      const own = new Set(D.tech.map((t) => t.zone)), rest = zones().filter((z) => !own.has(z.key));
      box.innerHTML = nov() + `<p>AI 봇이 혼자 달려 보며 찾아낸 기술이에요. 봇의 차와 버튼은 사람과 똑같아서 모두 따라 할 수 있어요. 많이 빨라지는 것부터 있어요.${D.tech.some((t) => t.demo) ? ' 봇의 손이 너무 빨라 보고 따라 하기 어려운 기술은 연습장 시범으로 찍었어요.' : ''}</p><div class="bklist">${D.tech.map((t) => `<button class="bkrow" data-b="one" data-v="${t.id}"><img src="book/${t.id}.jpg" alt="" loading="lazy"><span><b>${E(t.name)}</b><em>${E(t.big)}</em><small>난이도 ${E(t.hard)}${won(t.zone) ? ' · ' + E(won(t.zone)) : ''}</small></span></button>`).join('')}</div>` +
        (rest.length ? `<h3>기본기 연습</h3><p class="soft">영상은 없지만 연습장에서 시범을 볼 수 있어요. 누르면 바로 그 구역으로 가요.</p><div class="bkbase" style="margin-top:10px">${rest.map((z) => `<button data-b="drill" data-v="${z.key}"><b>${E(z.name)}</b><small>${E(won(z.key) || z.goal || '마음껏 달리기')}</small></button>`).join('')}</div>` : '') +
        (D.tips && D.tips.length ? `<h3>드리프트 요령</h3><p class="soft">기본 카트로 200km/h에서 버튼을 넣어 재 본 요령이에요. 영상은 없어요.</p><dl class="bktips">${D.tips.map((t) => `<dt>${E(t[0])}</dt><dd>${E(t[1])}</dd>`).join('')}</dl>` : '') +
        `<p class="soft" style="margin-top:20px">${E(D.how)}</p>${D.none ? `<p class="soft" style="margin-top:8px">${E(D.none)}</p>` : ''}`;
    }
    function detail(t, box, foot) {
      const z = zones().find((q) => q.key === t.zone);
      box.innerHTML = `<div class="bkone"><div><div class="bkfilm"><video muted loop playsinline preload="auto" poster="book/${t.id}.jpg" src="book/${t.id}.mp4" aria-label="${E(t.name)} 영상"></video></div><div class="bkkeys"><svg role="img" aria-label="봇이 누른 버튼"></svg><div class="bkctl"><button class="play">재생</button><button class="slow" aria-pressed="false">느리게</button></div></div></div>
        <div><p class="bkgain">${E(t.big)}</p><p class="soft">${E(t.meas)}</p>${nov(t.id)}<ol>${t.steps.map((s) => `<li>${E(s)}</li>`).join('')}</ol><p>${E(t.why)}</p><p class="bkhard"><b>난이도 ${E(t.hard)}</b><span class="soft">${E(t.hardWhy)}</span></p>${z && won(z.key) ? `<p class="bkhard">${E(won(z.key))}</p>` : ''}</div></div>`;
      const v = box.querySelector('video'), p = box.querySelector('.play'), s = box.querySelector('.slow'), go = () => { const q = v.play(); if (q && q.catch) q.catch(() => { /* 저절로 재생이 막힌 폰: 단추를 누르면 됨 */ }); };
      v.onplay = () => { p.textContent = '멈춤'; }; v.onpause = () => { p.textContent = '재생'; }; p.onclick = v.onclick = () => { if (v.paused) go(); else v.pause(); };
      s.onclick = () => { const on = s.getAttribute('aria-pressed') !== 'true'; s.setAttribute('aria-pressed', on); v.playbackRate = on ? 0.4 : 1; if (v.paused) go(); };
      v.onerror = () => { const c = v.isConnected && box.querySelector('.bkctl'); if (c) c.innerHTML = '<p class="soft">영상을 받지 못했어요. 인터넷이 되면 다시 볼 수 있어요.</p>'; };
      strip(box.querySelector('svg'), v, t.keys); if (!calm()) go();
      foot.hidden = false; foot.innerHTML = '<button data-b="step" data-v="-1" aria-label="앞 기술">◀</button>' + (z ? `<button class="go" data-b="drill" data-v="${z.key}">연습장에서 연습하기</button>` : '') + '<button data-b="step" data-v="1" aria-label="다음 기술">▶</button>';
      host.ready(); // (이 기술을 보는 동안 연습장을 미리 지어 둠)
    }
    function courses(box, foot) {
      const c = D.courses.find((q) => q.id === course) || D.courses.find((q) => q.id === host.track()) || D.courses[0]; course = c.id;
      const xs = c.p.map((q) => q[0]), zs = c.p.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), W = 400, H = 250, k = Math.min((W - 48) / (x1 - x0), (H - 48) / (z1 - z0)), X = (x) => (W / 2 + (x - (x0 + x1) / 2) * k).toFixed(1), Y = (z) => (H / 2 - (z - (z0 + z1) / 2) * k).toFixed(1), L = (a) => a.map((q) => X(q[0]) + ',' + Y(q[1])).join(' ');
      const px = (q) => [+X(q[0]), +Y(q[1])], put = [], free = (x, y) => Math.hypot(x - px(c.p[0])[0], y - px(c.p[0])[1]) > 18 && put.every((p) => Math.hypot(x - p[0], y - p[1]) > 23) && x > 12 && y > 12 && x < W - 12 && y < H - 12;
      const spot = (a) => { const m = a.length >> 1, L = []; for (let i = 0; i <= m; i++) for (const j of [m + i, m - i]) if (a[j]) L.push(px(a[j])); for (let k = 0; k < 12; k++) L.push([L[0][0] + 24 * Math.cos(k * 0.524), L[0][1] + 24 * Math.sin(k * 0.524)]); const r = L.find((q) => free(...q)) || L[0]; put.push(r); return r; }; // 번호는 구간 가운데에. 출발선의 흰 점이나 먼저 놓은 번호를 덮으면 길을 따라, 그래도 덮으면 길 옆으로 비킴
      const line = (a, color) => `<polyline points="${L(a)}" fill="none" stroke="${color}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>`;
      box.innerHTML = `<select id="bkcourse" aria-label="코스 고르기">${D.courses.map((q) => `<option value="${q.id}"${q === c ? ' selected' : ''}>${E(host.name(q.id))}</option>`).join('')}</select>${nov() && `<div style="margin-top:10px">${nov()}</div>`}<div class="bkone" style="margin-top:12px"><svg class="bkmap" viewBox="0 0 ${W} ${H}" role="img" aria-label="${E(host.name(c.id))} 지도">${line(c.p, '#4a5060')}${c.z.map((z) => line(z.p, '#ff3d8b')).join('')}<circle cx="${X(c.p[0][0])}" cy="${Y(c.p[0][1])}" r="5" fill="#fff"/>${c.z.map((z, i) => { const [x, y] = spot(z.p); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="11" fill="#ff3d8b" stroke="#1d1f29" stroke-width="2"/><text x="${x.toFixed(1)}" y="${(y + 4.5).toFixed(1)}">${i + 1}</text>`; }).join('')}</svg>
        <div><p class="bktime"><span>${E(D.a)} <b>${sec(c.best)}</b></span><span>${E(D.b)} <b>${sec(c.base)}</b></span></p>${c.link ? `<p class="bknote">${E(c.link)}</p>` : ''}${c.z.map((z, i) => `<div class="bkspot"><i>${i + 1}</i><span>${E(z.name)}<small>${E(z.tip)}</small></span><b>−${sec(z.gain)}</b></div>`).join('')}</div></div>
        <p class="soft" style="margin-top:14px">번호는 봇이 시간을 많이 버는 자리예요. 흰 점은 출발선이에요. ${E(D.note)}</p>`;
      foot.hidden = false; foot.innerHTML = `<button data-b="pick" data-v="${c.id}">이 코스 고르기</button><button class="go" data-b="line" data-v="${c.id}">봇의 길을 보며 달리기</button>`;
    }
    function open(what) {
      if (!root) build(); shown = true; if (what === 'courses') tab = 'courses'; else { tab = 'tech'; id = what || null; } course = null;
      root.hidden = false; const l = document.getElementById('lobby'); if (l) l.inert = true; document.body.style.overflow = 'hidden'; render(); root.focus({ preventScroll: true });
    }
    function hide() { if (!shown) return; shown = false; const v = root.querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); v.load(); } $('main .in').textContent = ''; root.hidden = true; const l = document.getElementById('lobby'); if (l) l.inert = false; document.body.style.overflow = ''; }
    function close() { hide(); host.closed(); }
    return { open, close, isOpen: () => shown, at: () => ({ tab, id, course }) };
  }
  window.SkillBook = { create };
})();
