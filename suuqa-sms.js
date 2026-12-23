/* =====================================================================
   suuqa-sms.js  —  SMS Forwarder + Webhook (Qaybta 7aad: Suuq Online-ka)
   Waxay ka qaadaysaa magaca + lambarka fariimaha lacag-bixinta (EVC/Zaad/eDahab)
   una kaydisaa macaamiisha dukaanka si otomaatig ah (xog kasta dukaankeeda oo keliya).
   Ku dar index.html: <script src="suuqa-sms.js"></script>  (ka hor </body>)
   ===================================================================== */
(function () {
  'use strict';
  if (window.__suuqaSmsLoaded) return;
  window.__suuqaSmsLoaded = true;

  const OWNER_KEY = 'suuqa_sms_owner_v1';   // dukaanka telefoonkan SMS-kiisa lagu shubayo
  const PEND_KEY = 'suuqa_sms_pending_v1';  // fariimaha sugaya
  const URL_KEY = 'suuqa_sms_url_v1';
  const SALE_KEY = 'suuqa_sms_sale_v1_';

  const readJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (_) { return d; } };
  const l9 = p => String(p || '').replace(/\D/g, '').slice(-9);
  const owner = () => localStorage.getItem(OWNER_KEY) || '';
  const BAD = /^(taariikh|date|haraaga|balance|ref|evc|evcplus|zaad|edahab|sahal|fadlan|mahadsanid|lacag|ku|oo|iyo|number|lambar|waqtiga|time|tx|txn|transaction)$/i;

  function cleanName(s) {
    const out = [];
    for (const x of String(s || '').trim().split(/\s+/)) {
      const y = x.replace(/[^A-Za-z'\-]/g, '');
      if (!y || BAD.test(y)) break;
      out.push(y);
      if (out.length >= 4) break;
    }
    const n = out.join(' ');
    return n.length >= 2 ? n.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()) : '';
  }

  function parseSms(body) {
    const t = String(body || '').replace(/\s+/g, ' ').trim();
    const own = l9($('bizNumberInput') ? $('bizNumberInput').value : '');
    let amount = 0;
    const am = t.match(/\$\s*([\d,]*\.?\d+)/) || t.match(/([\d,]*\.?\d+)\s*(?:\$|usd|dollar)/i);
    if (am) amount = num(am[1].replace(/,/g, ''));
    let phone = '', pm;
    const re = /(?<!\d)(?:\+?252|00252|0)?([679]\d{8})(?!\d)/g;
    while ((pm = re.exec(t))) { if (pm[1] !== own) { phone = pm[1]; break; } }
    const gotIt = /heshay|received|ka\s+timid|soo\s+gaadhay/i.test(t);
    const sentOut = /u\s+dirtay|ugu\s+dirtay|ugu\s+shubtay|sent\s+to|bixisay|laga\s+jaray|iibsatay/i.test(t);
    const incoming = gotIt || !sentOut;
    const cands = [];
    const p1 = t.match(/\(\s*([A-Za-z][A-Za-z .'\-]{1,40}?)\s*\)/); if (p1) cands.push(p1[1]);
    const p2 = t.match(/(?:ka\s+heshay|ka\s+timid|from|ku\s+soo\s+diray)\s+([A-Za-z][A-Za-z .'\-]{1,40})/i); if (p2) cands.push(p2[1]);
    if (phone) {
      const p3 = t.match(new RegExp("(?:\\+?252|0)?" + phone + "\\)?\\s*[(:,\\-]?\\s*([A-Za-z][A-Za-z .'\\-]{1,30})"));
      if (p3) cands.push(p3[1]);
    }
    let name = '';
    for (const c of cands) { const n = cleanName(c); if (n) { name = n; break; } }
    return { phone, name, amount, incoming };
  }

  function queue(p) {
    const a = readJSON(PEND_KEY, []);
    a.push(p);
    try { localStorage.setItem(PEND_KEY, JSON.stringify(a.slice(-200))); } catch (_) {}
  }

  function forward(rec, body, ts) {
    const url = (localStorage.getItem(URL_KEY + '_' + activeTenant) || '').trim();
    if (!/^https?:\/\//i.test(url)) return;
    try {
      fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenantId: activeTenant, name: rec.name, phone: rec.phone, amount: rec.amount, body, ts }) }).catch(() => {});
    } catch (_) {}
  }

  // Si toos ah ugu kaydi dukaanka hadda furan
  function apply(p) {
    const body = String(p.body || p.message || p.text || '');
    const ps = body ? parseSms(body) : { incoming: true, amount: 0, phone: '', name: '' };
    const phone = l9(p.phone || ps.phone);
    if (phone.length < 9 || !/^[679]/.test(phone)) return { ok: true, ignored: true };
    if (ps.incoming === false && !p.phone) return { ok: true, ignored: true };
    const ts = num(p.ts || p.timestamp) || Date.now();
    const key = String(p.id || (l9(p.sender) + '|' + body + '|' + Math.floor(ts / 60000)));
    if (!Array.isArray(db.smsLog)) db.smsLog = [];
    if (db.smsLog.some(x => x.key === key)) return { ok: true, duplicate: true };
    const amount = p.amount != null ? num(p.amount) : (ps.amount || 0);
    const name = cleanName(p.name) || ps.name || '';
    const finalName = name || ('Macmiil (' + phone + ')');
    const now = Date.now();

    let cust = db.customers.find(c => l9(c.phone) === phone);
    if (!cust) {
      cust = { id: now, tenantId: activeTenant, storeId: activeTenant, name: finalName, phone,
               marketType: ONLINE_LBL, source: 'SMS', createdAt: now };
      db.customers.unshift(cust);
    } else if (name && /^Macmiil \(/.test(String(cust.name || ''))) {
      cust.name = name;
    }

    if (amount > 0 && localStorage.getItem(SALE_KEY + activeTenant) !== 'off') {
      db.sales.unshift({ id: now + 1, tenantId: activeTenant, product: 'Lacag SMS — ' + cust.name, qty: 1, total: amount,
        cost: 0, saleChannel: 'jumlo', source: 'SMS', phone, timestamp: now, createdAt: now,
        date: new Date(now).toISOString().split('T')[0] });
    }
    const rec = { key, time: ts, name: cust.name, phone, amount };
    db.smsLog.unshift(rec);
    db.smsLog = db.smsLog.slice(0, 100);
    saveData('📩 ' + cust.name + ' (' + phone + ')' + (amount > 0 ? ' • ' + money(amount) : '') + ' waa la kaydiyay.');
    forward(rec, body, ts);
    return { ok: true, saved: true, name: cust.name, phone, amount };
  }

  // Marinta amaanka ah: kaliya dukaanka SMS-ka lagu shubayo
  function handle(p) {
    p = p || {};
    const o = owner();
    if (!o) return { ok: false, error: 'SMS Forwarder lama shidin.' };
    if (!activeTenant || activeTenant !== o) { queue(p); return { ok: true, queued: true }; }
    return apply(p);
  }

  function flushPending() {
    if (!activeTenant || owner() !== activeTenant) return;
    const a = readJSON(PEND_KEY, []);
    if (!a.length) return;
    try { localStorage.removeItem(PEND_KEY); } catch (_) {}
    a.forEach(p => apply(p));
  }

  function receiveBatch(list) {
    const arr = Array.isArray(list) ? list : [list];
    const res = arr.map(handle);
    return { ok: res.every(r => r && (r.ok || r.duplicate)), count: arr.length };
  }

  /* ---------- API ---------- */
  const api = window.SuuqaAPI = window.SuuqaAPI || {};
  api.receiveSms = (sender, body, ts, id) => handle({ sender, body, ts, id });
  api.receiveBatch = receiveBatch;
  api.webhook = handle;
  window.addEventListener('message', e => {
    const d = e && e.data;
    if (!d || typeof d !== 'object' || d.type !== 'SUUQA_SMS') return;
    const r = receiveBatch(d.payload || d);
    if (e.source && d.requestId) { try { e.source.postMessage({ type: 'SUUQA_SMS_RESULT', requestId: d.requestId, result: r }, '*'); } catch (_) {} }
  });

  /* ---------- UI ---------- */
  const st = document.createElement('style');
  st.textContent = '#sfCard{margin-top:16px;padding:14px;border-radius:10px;background:var(--surface-soft);border:1px solid var(--border-color)}' +
    '#sfCard textarea,#sfCard input[type=text]{width:100%;padding:8px 10px;border-radius:8px;border:1px solid var(--border-color);background:var(--white);color:var(--primary-color);font-size:13px;margin-top:6px}' +
    '#sfCard label.sf-l{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;margin-top:8px}' +
    '#sfPreview{margin-top:8px;font-size:12.5px;font-weight:700;color:#0f766e}';
  document.head.appendChild(st);

  function injectCard() {
    if ($('sfCard')) return true;
    const target = document.querySelector('#sec-1 .online-cart-box');
    if (!target) return false;
    const d = document.createElement('div');
    d.id = 'sfCard';
    d.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">' +
      '<strong>📩 SMS Forwarder &amp; Webhook</strong><span class="cart-badge-pill" id="sfBadge">Dansan</span></div>' +
      '<p style="font-size:12.5px;opacity:.8;margin-top:6px">Fariimaha lacag-bixinta (EVC / Zaad / eDahab) ee telefoonkan soo gala, magaca iyo lambarka macmiilka si otomaatig ah ayaa loogu kaydinayaa liiska macaamiisha hoose. Waxay u baahan tahay App-ka Android-ka (Suuqa SMS).</p>' +
      '<label class="sf-l"><input type="checkbox" id="sfOn" onchange="sfToggle(this)"> Shid SMS Forwarder ganacsigan</label>' +
      '<label class="sf-l"><input type="checkbox" id="sfSale" onchange="sfSaleToggle(this)"> Lacagta sidoo kale iib ahaan u diiwaangeli</label>' +
      '<input type="text" id="sfUrl" placeholder="Server webhook URL (ikhtiyaari) — https://..." onchange="sfSaveUrl(this.value)">' +
      '<textarea id="sfTest" rows="2" placeholder="Tijaabo: ku dheji SMS-ka EVC ama Zaad halkan..."></textarea>' +
      '<div class="action-btn-group" style="margin-top:8px"><button type="button" class="btn" style="background:#0284c7" onclick="sfTest(false)">🔍 Tijaabi</button>' +
      '<button type="button" class="btn btn-success" onclick="sfTest(true)">💾 Kaydi</button>' +
      '<span id="sfPending" style="font-size:12px;font-weight:700;color:#d97706"></span></div>' +
      '<div id="sfPreview"></div>' +
      '<table><thead><tr><th>Waqtiga</th><th>Magaca</th><th>Lambarka</th><th>Lacagta</th></tr></thead><tbody id="sfLogBody"></tbody></table>';
    target.parentNode.insertBefore(d, target);
    return true;
  }

  function renderCard() {
    if (!injectCard()) return;
    const on = !!activeTenant && owner() === activeTenant;
    $('sfOn').checked = on;
    $('sfBadge').textContent = on ? 'Shidan ✅' : 'Dansan';
    $('sfSale').checked = localStorage.getItem(SALE_KEY + activeTenant) !== 'off';
    const u = $('sfUrl');
    if (u && document.activeElement !== u) u.value = localStorage.getItem(URL_KEY + '_' + activeTenant) || '';
    const pend = readJSON(PEND_KEY, []).length;
    $('sfPending').textContent = pend ? '⏳ ' + pend + ' fariin ayaa sugaya' : '';
    const log = Array.isArray(db.smsLog) ? db.smsLog : [];
    $('sfLogBody').innerHTML = log.length
      ? log.slice(0, 8).map(x => '<tr><td>' + esc(new Date(x.time).toLocaleString()) + '</td><td><strong>' + esc(x.name) + '</strong></td><td>' + esc(x.phone) + '</td><td>' + (x.amount > 0 ? esc(money(x.amount)) : '-') + '</td></tr>').join('')
      : '<tr><td colspan="4">Weli SMS lama helin.</td></tr>';
  }

  window.sfToggle = function (chk) {
    if (!activeTenant) { chk.checked = false; return; }
    const s = JSON.parse(sessionStorage.getItem(K.sess) || 'null') || {};
    if (chk.checked && s.impersonatedByAdmin) {
      chk.checked = false;
      showToast('Maamulka Guud ma shidi karo SMS Forwarder-ka dukaanka kale.');
      return;
    }
    if (chk.checked) { localStorage.setItem(OWNER_KEY, activeTenant); flushPending(); showToast('SMS Forwarder waa la shiday ✅'); }
    else if (owner() === activeTenant) { localStorage.removeItem(OWNER_KEY); showToast('SMS Forwarder waa la damiyay.'); }
    renderCard();
  };
  window.sfSaleToggle = function (chk) {
    if (!activeTenant) return;
    localStorage.setItem(SALE_KEY + activeTenant, chk.checked ? 'on' : 'off');
  };
  window.sfSaveUrl = function (v) {
    if (!activeTenant) return;
    localStorage.setItem(URL_KEY + '_' + activeTenant, String(v || '').trim());
    showToast('URL-ka waa la kaydiyay.');
  };
  window.sfTest = function (save) {
    const body = ($('sfTest').value || '').trim();
    const pv = $('sfPreview');
    if (!body) { showToast('Ku dheji SMS marka hore.'); return; }
    const r = parseSms(body);
    if (!r.phone) { pv.textContent = '⚠️ Lambar lama helin fariintan.'; return; }
    pv.textContent = '👤 ' + (r.name || '(magac ma jiro)') + ' • 📞 ' + r.phone + (r.amount > 0 ? ' • 💵 ' + money(r.amount) : '');
    if (save) { apply({ body, sender: 'manual', id: 'm' + Date.now() }); $('sfTest').value = ''; }
  };

  /* ---------- Hooks (ma beddelayaan koodka hore, waxay kaliya ku dhejiyaan) ---------- */
  const _renderAll = renderAll;
  renderAll = function () { _renderAll.apply(this, arguments); try { renderCard(); } catch (_) {} };
  const _load = loadStoreData;
  loadStoreData = function () { _load.apply(this, arguments); try { flushPending(); } catch (_) {} };

  try { renderCard(); flushPending(); } catch (_) {}
})();
