'use strict';
/* Myanmar Live — Myanmar 2D live results viewer.
   Data: ThaiStock2D public API (SET index + Value from Stock Exchange of Thailand).
   2D = SET hundredths digit + Value units digit. Results display only. */

var API_LIVE = 'https://api.thaistock2d.com/live';
var API_HISTORY = 'https://api.thaistock2d.com/2d_result';
var ROUNDS = ['11:00', '12:01', '15:00', '16:30']; // Asia/Yangon official times
var CACHE_KEY = 'myanmar-live-cache-v1';

var state = { live: null, history: [], fetchedAt: 0, lastTwod: null };

/* ---------- time helpers (Asia/Yangon) ---------- */
function yangonNow() {
  var parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Yangon', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    weekday: 'short'
  }).formatToParts(new Date());
  var o = {};
  parts.forEach(function (p) { o[p.type] = p.value; });
  return {
    date: o.year + '-' + o.month + '-' + o.day,
    weekday: o.weekday, // Mon..Sun
    seconds: (+o.hour % 24) * 3600 + (+o.minute) * 60 + (+o.second)
  };
}
function isWeekday(w) { return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].indexOf(w) >= 0; }
/* Thai market sessions in Myanmar time: 09:30–12:00 and 14:00–16:30 */
function marketOpen(now) {
  if (!isWeekday(now.weekday)) return false;
  var s = now.seconds;
  return (s >= 9.5 * 3600 && s <= 12 * 3600) || (s >= 14 * 3600 && s <= 16.5 * 3600);
}
function nextResult(now) {
  for (var i = 0; i < ROUNDS.length; i++) {
    var p = ROUNDS[i].split(':');
    var t = (+p[0]) * 3600 + (+p[1]) * 60;
    if (isWeekday(now.weekday) && now.seconds < t) return { label: ROUNDS[i], inSec: t - now.seconds, today: true };
  }
  return { label: ROUNDS[0], inSec: null, today: false };
}
function fmtCountdown(sec) {
  var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  return pad(h) + ':' + pad(m) + ':' + pad(s);
}
var MY_MONTHS = ['ဇန်နဝါရီ', 'ဖေဖော်ဝါရီ', 'မတ်', 'ဧပြီ', 'မေ', 'ဇွန်',
  'ဇူလိုင်', 'ဩဂုတ်', 'စက်တင်ဘာ', 'အောက်တိုဘာ', 'နိုဝင်ဘာ', 'ဒီဇင်ဘာ'];
function fmtDate(iso) {
  var p = iso.split('-');
  return (+p[2]) + ' ' + MY_MONTHS[(+p[1]) - 1] + ' ' + p[0];
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

/* ---------- network (CapacitorHttp on device, fetch in browser) ---------- */
function httpGetJson(url) {
  var cap = window.Capacitor;
  if (cap && cap.isNativePlatform && cap.isNativePlatform() &&
      cap.Plugins && cap.Plugins.CapacitorHttp) {
    return cap.Plugins.CapacitorHttp.get({ url: url }).then(function (r) {
      return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    });
  }
  return fetch(url).then(function (r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  });
}

function loadCache() {
  try {
    var raw = localStorage.getItem(CACHE_KEY);
    if (raw) { var c = JSON.parse(raw); state.live = c.live; state.history = c.history || []; }
  } catch (e) { /* ignore */ }
}
function saveCache() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ live: state.live, history: state.history }));
  } catch (e) { /* ignore */ }
}

function refresh() {
  var btn = document.getElementById('refreshBtn');
  btn.classList.add('spinning');
  var jobs = [
    httpGetJson(API_LIVE).then(function (d) { state.live = d; }),
    httpGetJson(API_HISTORY).then(function (d) { if (Array.isArray(d)) state.history = d; })
  ];
  return Promise.allSettled(jobs).then(function (res) {
    btn.classList.remove('spinning');
    var ok = res.some(function (r) { return r.status === 'fulfilled'; });
    if (ok) { state.fetchedAt = Date.now(); saveCache(); }
    render(ok);
  });
}

/* ---------- data shaping ---------- */
function todayRounds(now) {
  var byTime = {};
  // history entry for today (appears once results exist)
  state.history.forEach(function (day) {
    if (day.date === now.date) {
      (day.child || []).forEach(function (c) {
        byTime[c.time.slice(0, 5)] = { set: c.set, value: c.value, twod: c.twod };
      });
    }
  });
  // /live result array, when it is today's
  if (state.live && Array.isArray(state.live.result)) {
    state.live.result.forEach(function (r) {
      if (r.stock_date === now.date) {
        byTime[r.open_time.slice(0, 5)] = { set: r.set, value: r.value, twod: r.twod };
      }
    });
  }
  return byTime;
}

/* ---------- render ---------- */
function render(online) {
  var now = yangonNow();
  document.getElementById('todayLine').textContent = fmtDate(now.date) + ' · မြန်မာချိန်';

  var open = marketOpen(now);
  var badge = document.getElementById('marketBadge');
  badge.textContent = open ? '● ဈေးဖွင့်နေသည်' : 'ဈေးပိတ်';
  badge.className = 'badge ' + (open ? 'open' : 'closed');

  var live = state.live && state.live.live ? state.live.live : null;
  var hasLive = !!(live && live.twod && live.twod !== '--');
  var numEl = document.getElementById('liveNumber');
  var twod = hasLive ? live.twod : '--';
  if (twod !== state.lastTwod) {
    numEl.textContent = twod;
    numEl.classList.remove('flip'); void numEl.offsetWidth; numEl.classList.add('flip');
    state.lastTwod = twod;
  }
  numEl.classList.toggle('live', open && hasLive);
  document.getElementById('liveSet').textContent = hasLive ? live.set : '--';
  document.getElementById('liveValue').textContent = hasLive ? live.value : '--';
  document.getElementById('liveTime').textContent =
    hasLive && live.time && live.time !== '--' ? live.time.slice(0, 8) : '';

  var nr = nextResult(now);
  var cd = document.getElementById('countdown');
  if (nr.today) {
    cd.innerHTML = 'နောက်ရလဒ် <b>' + nr.label + '</b> အတွက် <b>' + fmtCountdown(nr.inSec) + '</b>';
  } else {
    cd.textContent = 'နောက်ရလဒ် — နောက်ဈေးဖွင့်ရက် ' + nr.label;
  }

  // today's official results
  var byTime = todayRounds(now);
  document.getElementById('todayResults').innerHTML = ROUNDS.map(function (t, i) {
    var r = byTime[t];
    if (r) {
      return '<div class="card result-card" style="animation-delay:' + (i * 70) + 'ms">' +
        '<div class="r-time">' + t + '</div>' +
        '<div class="r-num shimmer">' + esc(r.twod) + '</div>' +
        '<div class="r-sv">SET ' + esc(r.set) + ' · Value ' + esc(r.value) + '</div></div>';
    }
    return '<div class="card result-card pending" style="animation-delay:' + (i * 70) + 'ms">' +
      '<div class="r-time">' + t + '</div><div class="r-num">--</div>' +
      '<div class="r-sv">မထွက်သေးပါ</div></div>';
  }).join('');

  document.getElementById('statusLine').textContent = online === false
    ? 'အင်တာနက် မရပါ — နောက်ဆုံး သိမ်းထားသော ဒေတာ ပြနေသည်'
    : '';

  renderHistory();
  renderKeys();
}

function renderHistory() {
  var el = document.getElementById('historyList');
  if (!state.history.length) {
    el.innerHTML = '<p class="empty">မှတ်တမ်း မရသေးပါ</p>';
    return;
  }
  el.innerHTML = state.history.map(function (day, i) {
    var byTime = {};
    (day.child || []).forEach(function (c) { byTime[c.time.slice(0, 5)] = c.twod; });
    var rounds = ROUNDS.map(function (t) {
      return '<div><div class="t">' + t + '</div><div class="n">' +
        esc(byTime[t] || '--') + '</div></div>';
    }).join('');
    return '<div class="card day-card" style="animation-delay:' + Math.min(i, 8) * 50 + 'ms">' +
      '<div class="d-date">' + fmtDate(day.date) + '</div>' +
      '<div class="day-rounds">' + rounds + '</div></div>';
  }).join('');
}

function renderKeys() {
  var el = document.getElementById('keysBody');
  var days = state.history.slice(0, 20);
  var nums = [];
  days.forEach(function (day) {
    (day.child || []).forEach(function (c) {
      if (/^\d{2}$/.test(c.twod)) nums.push(c.twod);
    });
  });
  if (!nums.length) {
    el.innerHTML = '<p class="empty">စာရင်းအင်း အတွက် ဒေတာ မရသေးပါ</p>';
    return;
  }
  var pair = {}, head = {}, tail = {}, digit = {};
  nums.forEach(function (n) {
    pair[n] = (pair[n] || 0) + 1;
    head[n[0]] = (head[n[0]] || 0) + 1;
    tail[n[1]] = (tail[n[1]] || 0) + 1;
    digit[n[0]] = (digit[n[0]] || 0) + 1;
    digit[n[1]] = (digit[n[1]] || 0) + 1;
  });
  function top(obj, n) {
    return Object.keys(obj).sort(function (a, b) {
      return obj[b] - obj[a] || (a < b ? -1 : 1);
    }).slice(0, n).map(function (k) { return [k, obj[k]]; });
  }
  var absent = [];
  for (var i = 0; i < 100; i++) {
    var n = (i < 10 ? '0' : '') + i;
    if (!pair[n]) absent.push(n);
  }
  function chips(list, withCount) {
    return '<div class="chips">' + list.map(function (item, i) {
      var label = Array.isArray(item) ? item[0] : item;
      var sub = withCount && Array.isArray(item) ? '<small>' + item[1] + ' ကြိမ်</small>' : '';
      return '<span class="chip" style="animation-delay:' + (i * 60) + 'ms">' +
        esc(label) + sub + '</span>';
    }).join('') + '</div>';
  }
  function countRows(obj) {
    return top(obj, 5).map(function (kv) {
      return '<div class="count-row"><span>' + kv[0] + '</span><b>' + kv[1] + ' ကြိမ်</b></div>';
    }).join('');
  }
  el.innerHTML =
    '<div class="card key-card"><h3>ကီး ဂဏန်း (နောက်ဆုံး ' + days.length + ' ရက်)</h3>' +
      chips(top(pair, 6), true) + '</div>' +
    '<div class="card key-card"><h3>အပူဆုံး ဂဏန်း</h3>' + chips(top(digit, 6), true) + '</div>' +
    '<div class="counts">' +
      '<div class="card key-card"><h3>ထိပ်စီး အများဆုံး</h3>' + countRows(head) + '</div>' +
      '<div class="card key-card"><h3>နောက်ပိတ် အများဆုံး</h3>' + countRows(tail) + '</div>' +
    '</div>' +
    '<div class="card key-card"><h3>မထွက်သေးသော ဂဏန်း (' + absent.length + ' လုံး)</h3>' +
      chips(absent.slice(0, 12), false) + '</div>';
}

/* ---------- tabs ---------- */
var TABS = ['today', 'history', 'keys'];
function selectTab(name) {
  TABS.forEach(function (t) {
    document.getElementById('tab-' + t).classList.toggle('active', t === name);
  });
  document.querySelectorAll('.tabbar .tab').forEach(function (b) {
    b.classList.toggle('active', b.dataset.tab === name);
  });
  document.getElementById('tabPill').style.transform =
    'translateX(' + (TABS.indexOf(name) * 100) + '%)';
}
document.querySelectorAll('.tabbar .tab').forEach(function (b) {
  b.addEventListener('click', function () { selectTab(b.dataset.tab); });
});
document.getElementById('refreshBtn').addEventListener('click', refresh);

/* ---------- boot + timers ---------- */
loadCache();
render(true);
refresh();
/* countdown + clock every second; live data every 15s while market is open,
   otherwise every 2 minutes so results appear promptly after each round. */
setInterval(function () { render(true); }, 1000);
setInterval(function () {
  if (marketOpen(yangonNow()) || Date.now() - state.fetchedAt > 120000) refresh();
}, 15000);
