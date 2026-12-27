/* 生物化学自学网页 — 学习/答题/错题本/手写/统计/备份
   纯前端，localStorage 本地存储。 */
(function () {
  "use strict";

  /* ---------- constants ---------- */
  var CAUSES = [
    ["concept", "概念不清"],
    ["memory", "记忆错误"],
    ["understand", "理解偏差"],
    ["careless", "审题失误"],
    ["other", "其他"]
  ];
  var PREFIX = "biochem_";
  var CHAPTER_TEST_MODE = false;

  /* ---------- storage ---------- */
  function jget(k, def) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function jset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn("存储失败", e); } }
  function skey(cid, kind) { return PREFIX + kind + ":" + cid; }
  function touch(cid) { jset(skey(cid, "last"), Date.now()); }

  function mcqStore(cid) { return jget(skey(cid, "mcq"), {}); }
  function judgeStore(cid) { return jget(skey(cid, "judge"), {}); }
  function fillStore(cid) { return jget(skey(cid, "fill"), {}); }
  function selfStore(cid) { return jget(skey(cid, "self"), {}); }
  function seenStore(cid) { return jget(skey(cid, "seen"), {}); }
  function textStore(cid) { return jget(skey(cid, "text"), {}); }
  function saveText(cid, qid, val) {
    var s = textStore(cid); s[qid] = val; jset(skey(cid, "text"), s); touch(cid);
  }
  function wrongList(cid) { return jget(skey(cid, "wrong"), []); }
  function setWrong(cid, arr) { jset(skey(cid, "wrong"), arr); }

  function addWrong(cid, entry) {
    if (typeof refreshWrongFab === 'function') setTimeout(refreshWrongFab, 0);
    delete entry.chosen;
    var arr = wrongList(cid).filter(function (e) { return e.id !== entry.id; });
    arr.push(entry);
    setWrong(cid, arr);
  }
  function clearWrong(cid, id) {
    if (typeof refreshWrongFab === 'function') setTimeout(refreshWrongFab, 0);
    setWrong(cid, wrongList(cid).filter(function (e) { return e.id !== id; }));
  }

  /* ---------- 不懂 / 待问 ---------- */
  function confusedStore(cid) { return jget(skey(cid, "confused"), {}); }
  function setConfusedStore(cid, o) { jset(skey(cid, "confused"), o); }
  function isConfused(cid, kp) { return !!confusedStore(cid)[kp]; }
  function toggleConfused(cid, kp, note) {
    var o = confusedStore(cid);
    if (o[kp]) { delete o[kp]; }
    else { o[kp] = { note: note || "", ts: Date.now() }; }
    setConfusedStore(cid, o);
    return !!o[kp];
  }
  function confusedCount(cid) { return Object.keys(confusedStore(cid)).length; }
  function confusedAll() {
    var out = {};
    (window.MANIFEST || []).forEach(function (m) {
      var cs = confusedStore(m.id);
      Object.keys(cs).forEach(function (kp) { out[kp] = cs[kp]; });
    });
    return out;
  }

  /* ---------- 间隔复习 / 掌握度 / 打卡 状态层 ---------- */
  var SRS_KEY = PREFIX + "srs", KPS_KEY = PREFIX + "kpStats",
    STREAK_KEY = PREFIX + "streak", TASK_KEY = PREFIX + "tasks";
  var DAY = 86400000;

  function srsAll() { return jget(SRS_KEY, {}); }
  function srsSave(o) { jset(SRS_KEY, o); }
  function srsGet(id) { return srsAll()[id]; }
  /* rating: 2=会 1=模糊 0=不会 */
  function srsRate(id, rating) {
    if (!id) return null;
    var o = srsAll();
    var c = o[id] || { ease: 2.5, ivl: 0, reps: 0, lapses: 0, due: 0, last: 0 };
    var now = Date.now();
    if (rating >= 2) {
      c.reps = (c.reps || 0) + 1;
      if (c.reps <= 1) c.ivl = 1;
      else if (c.reps === 2) c.ivl = 3;
      else c.ivl = Math.round((c.ivl || 1) * (c.ease || 2.5));
      c.ease = Math.min(2.8, (c.ease || 2.5) + 0.1);
    } else if (rating === 1) {
      c.ivl = Math.max(1, Math.round((c.ivl || 1) * 0.6));
      c.ease = Math.max(1.3, (c.ease || 2.5) - 0.15);
    } else {
      c.reps = 0; c.ivl = 0; c.lapses = (c.lapses || 0) + 1;
      c.ease = Math.max(1.3, (c.ease || 2.5) - 0.2);
    }
    c.last = now; c.due = now + c.ivl * DAY;
    o[id] = c; srsSave(o);
    bumpTask("review");
    return c;
  }
  function srsDue() {
    var now = Date.now(), o = srsAll(), out = [];
    for (var k in o) if (o[k] && o[k].due <= now) out.push(k);
    return out;
  }
  function srsCount() { return Object.keys(srsAll()).length; }

  /* ---------- 闪卡作答记录 ---------- */
  function fcAnsAll() { return jget(PREFIX + "fcans", {}); }
  function fcAnsGet(id) { return fcAnsAll()[id]; }
  function fcAnsSave(id, mode, input, ok) {
    var o = fcAnsAll(), c = o[id] || { n: 0, okN: 0, attempts: [] };
    c.n++; if (ok) c.okN++;
    c.last = input; c.lastOk = ok; c.lastTs = Date.now(); c.lastMode = mode;
    c.attempts.push({ ts: Date.now(), mode: mode, input: input, ok: ok });
    if (c.attempts.length > 10) c.attempts.shift();
    o[id] = c; jset(PREFIX + "fcans", o);
  }

  function kpAll() { return jget(KPS_KEY, {}); }
  function kpRecord(kp, correct) {
    if (!kp) return;
    var o = kpAll(), c = o[kp] || { ok: 0, n: 0 };
    c.n++; if (correct) c.ok++;
    o[kp] = c; jset(KPS_KEY, o);
    bumpTask("practice");
    if (typeof window.__refreshHeat === "function") window.__refreshHeat();
    if (typeof window.__refreshBlocks === "function") window.__refreshBlocks();
    if (typeof window.__refreshChapterTestStats === "function") window.__refreshChapterTestStats();
  }
  function refreshMasteryViews() {
    if (typeof window.__refreshHeat === "function") window.__refreshHeat();
    if (typeof window.__refreshBlocks === "function") window.__refreshBlocks();
    if (typeof window.__refreshChapterTestStats === "function") window.__refreshChapterTestStats();
  }
  /* 0~1 掌握度：正确率(0.6) + 复习强度(0.4) */
  function kpMastery(kp) {
    var c = kpAll()[kp], s = srsGet(kp);
    var acc = (c && c.n) ? c.ok / c.n : null;
    var strength = s ? Math.min(1, (s.reps || 0) / 4) : 0;
    if (acc == null) return strength;
    return 0.6 * acc + 0.4 * strength;
  }

  function todayStr(d) { d = d || new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }
  function bumpTask(kind) {
    var all = jget(TASK_KEY, {}), t = todayStr();
    if (!all[t]) all[t] = { read: 0, review: 0, practice: 0 };
    all[t][kind] = (all[t][kind] || 0) + 1;
    jset(TASK_KEY, all);
    var st = jget(STREAK_KEY, { days: {}, last: "" });
    if (!st.days[t]) st.days[t] = 1; else st.days[t]++;
    st.last = t; jset(STREAK_KEY, st);
  }
  function taskState() {
    var all = jget(TASK_KEY, {}), t = todayStr();
    return all[t] || { read: 0, review: 0, practice: 0 };
  }
  function streakCount() {
    var st = jget(STREAK_KEY, { days: {} }), n = 0, d = new Date();
    for (var i = 0; i < 3650; i++) {
      if (st.days[todayStr(d)]) { n++; d.setDate(d.getDate() - 1); } else break;
    }
    return n;
  }

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (m) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[m]; }); }
  function cleanOCR(s) {
    var t = String(s == null ? "" : s).replace(/\u000b/g, "\n").replace(/\u0000/g, "").replace(/\r/g, "");
    t = t.replace(/CL\)/g, "(1)").replace(/C(10|[1-9])\)/g, "($1)");
    t = t.replace(/¢\s*\)/g, "（ ）").replace(/〈/g, "（").replace(/〉/g, "）");
    t = t.replace(/\bA\?\s*/g, "Δ9 ").replace(/CA[”\"\)]/g, "(Δ9)");
    t = t.replace(/Cl(?=\d)/g, "C").replace(/C(\d+)一C(\d+)/g, "C$1—C$2");
    t = t.replace(/豆薄酸/g, "豆蔻酸");
    return t.replace(/[ \t]+/g, " ").trim();
  }
  function annotateAbbr(s) {
    var map = [["SV","皂化值"],["IV","碘值"],["Mr","平均相对分子质量"],["TG","三酰甘油"],["KOH","氢氧化钾"],["I₂","碘"],["PUFA","多不饱和脂肪酸"],["SOD","超氧化物歧化酶"],["CAT","过氧化氢酶"],["GPx","谷胱甘肽过氧化物酶"],["CM","乳糜微粒"],["VLDL","极低密度脂蛋白"],["LDL","低密度脂蛋白"],["HDL","高密度脂蛋白"],["IU","国际单位"],["Km","米氏常数"],["Vmax","最大反应速度"],["kcat","转换数"]];
    map.forEach(function (pair) {
      var a = pair[0], cn = pair[1];
      if (s.indexOf(a + "（") >= 0) return;
      if (new RegExp(cn + "\\s*" + a).test(s)) return;
      var re = new RegExp("(^|[^A-Za-z])" + a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?=$|[^A-Za-z])");
      if (re.test(s)) s = s.replace(re, "$1" + a + "（" + cn + "）");
    });
    return s;
  }
  /* 把连排的参考答案拆成易读的分点（圈号 / 【小标题】 / 换行） */
  function fmtAns(s) {
    var t = esc(annotateAbbr(cleanOCR(s))).replace(/\r/g, "");
    t = t.replace(/\n+/g, "<br>");
    t = t.replace(/\s*([①-⑳])/g, "<br>$1");
    t = t.replace(/\s*(【[^】]{1,24}】)/g, "<br>$1");
    t = t.replace(/\s*(▸|•)\s*/g, "<br>$1 ");
    t = t.replace(/。\s*/g, "。<br>");
    t = t.replace(/(<br>)+/g, "<br>").replace(/^<br>/, "").replace(/<br>$/, "");
    return t;
  }
  function fmtExp(s) {
    var t = esc(annotateAbbr(cleanOCR(s))).replace(/^解析\s*[:：]\s*/, "").replace(/\r/g, "");
    var out = [];
    t.split(/\n+/).forEach(function (p) {
      p = p.trim(); if (!p) return;
      var arr = p.match(/[^。；;]+[。；;]?/g) || [p];
      arr.forEach(function (x) { x = x.trim(); if (x) out.push('<div class="exp-line">' + x + '</div>'); });
    });
    return out.join("");
  }
  function attachVoice(cid, target, opts) {
    opts = opts || {};
    var R = window.SpeechRecognition || window.webkitSpeechRecognition;
    var bar = el("div", "voicebar");
    var btn = el("button", "voicebtn", "🎤 语音输入");
    var status = el("span", "voice-status", "");
    btn.type = "button";
    bar.appendChild(btn); bar.appendChild(status);
    if (!R) {
      btn.disabled = true;
      btn.title = "当前浏览器不支持语音识别，请用 Mac 上的 Safari 或 Chrome";
      status.textContent = "请用 Safari / Chrome";
      return bar;
    }
    var rec = null, listening = false, base = "", finalText = "";
    function setUI(on, msg) {
      listening = on;
      btn.textContent = on ? "■ 停止听写" : "🎤 语音输入";
      btn.classList.toggle("on", on);
      status.textContent = msg || "";
    }
    function commit(text) {
      var add = String(text || "").trim();
      if (!add) return;
      var sep = base && /[\n\s]$/.test(base) ? "" : " ";
      target.value = base + (base ? sep : "") + add;
      target.dispatchEvent(new Event("input", { bubbles: true }));
    }
    btn.onclick = function () {
      if (listening) { try { rec.stop(); } catch (e) {} return; }
      if (!window.isSecureContext) { setUI(false, "请用 https 或 localhost 打开"); return; }
      if (window.__molVoice && window.__molVoice !== rec) { try { window.__molVoice.stop(); } catch (e) {} }
      if (window.__molVoiceOwner && window.__molVoiceOwner !== btn) { try { window.__molVoiceOwner.click(); } catch (e) {} }
      rec = new R();
      rec.lang = opts.lang || "zh-CN";
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      base = String(target.value || "");
      finalText = "";
      rec.onstart = function () { window.__molVoice = rec; window.__molVoiceOwner = btn; setUI(true, "听写中… 再点一次停止"); };
      rec.onresult = function (e) {
        var interim = "";
        for (var i = e.resultIndex; i < e.results.length; i++) {
          var tr = e.results[i][0].transcript;
          if (e.results[i].isFinal) finalText += tr; else interim += tr;
        }
        var text = finalText + interim;
        if (text) {
          var sep = base && /[\n\s]$/.test(base) ? "" : " ";
          target.value = base + (base ? sep : "") + text;
          target.dispatchEvent(new Event("input", { bubbles: true }));
        }
      };
      rec.onerror = function (e) {
        var m = { "not-allowed": "麦克风权限被拒绝，请在浏览器/系统设置中允许", "no-speech": "没有识别到语音，请再说一次", "audio-capture": "未找到麦克风", "network": "语音服务网络错误", "aborted": "已停止" };
        setUI(false, m[e.error] || ("语音识别失败：" + e.error));
      };
      rec.onend = function () {
        if (finalText) commit(finalText);
        window.__molVoice = null; window.__molVoiceOwner = null;
        setUI(false, finalText ? "已完成" : "");
      };
      try { rec.start(); } catch (e) { setUI(false, "无法启动语音识别，请重试"); }
    };
    return bar;
  }

  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function chNames() { var m = {}; (window.MANIFEST || []).forEach(function (x) { m[x.id] = x.title; }); return m; }

  function lev(a, b) {
    a = String(a); b = String(b);
    if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
    var prev = [], i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      var cur = [i];
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }
  function ratio(a, b) { a = String(a); b = String(b); var m = Math.max(a.length, b.length); return m ? 1 - lev(a, b) / m : 1; }

  function norm(s) {
    return String(s).toLowerCase()
      .replace(/[，,、;；\/|]+/g, " ")
      .replace(/[（）()【】\[\]{}“”"'’·:：.。\-—_~!！?？]/g, "")
      .replace(/\s+/g, " ").trim();
  }
  function tokens(s) { return norm(s).split(" ").filter(Boolean); }

  /* fuzzy match: exact / all-token-contained / per-token similarity */
  function fuzzyMatch(expected, user) {
    if (!user || !String(user).trim()) return false;
    var e = tokens(expected), u = norm(user), ut = u.split(" ").filter(Boolean);
    if (norm(expected) === u) return true;
    if (e.length && e.every(function (t) { return u.indexOf(t) >= 0; })) return true;
    if (e.length === ut.length && e.every(function (t, i) {
      return ratio(t, ut[i]) >= 0.8 || t.indexOf(ut[i]) >= 0 || ut[i].indexOf(t) >= 0;
    })) return true;
    // single-answer long string
    if (e.length === 1 && ratio(e[0], u) >= 0.82) return true;
    return false;
  }

  /* ================= handwriting ================= */
  /* 手写：矢量笔画（归一化坐标）。
     iPad/Apple Pencil 兼容：不用 setPointerCapture，整笔用 window 级 pointermove/up 跟踪，
     抬笔后再落笔也能写；逐段增量绘制（不再每个点全量重绘/重设画布）；保存防抖；
     书写期锁定选区，避免弹出系统“拷贝/查询/翻译”菜单。 */
  var HW_SAVE_T = null, HW_RO = null, HW_IO = null, HW_CVS = [], HW_PEN_T = 0, HW_THEME_OBS = null;
  function hwSetWriting(on) {
    window.__hwWriting = !!on;
    try { document.documentElement.classList.toggle("hw-writing", !!on); } catch (e) { }
  }
  function hwInk() { try { if (document.documentElement.getAttribute("data-theme") === "dark") return "#e8eef6"; } catch (e) { } return "#1a2b45"; }
  function hwW(e) { var pr = (e && typeof e.pressure === "number" && e.pressure > 0 && e.pressure <= 1) ? e.pressure : 0.5; return Math.max(1.1, Math.min(6.5, 2.2 * (0.45 + 1.25 * pr))); }
  function hwRedrawAll() { for (var i = 0; i < HW_CVS.length; i++) { var c = HW_CVS[i]; if (c && c._redraw && c.isConnected && c.offsetWidth) c._redraw(); } }
  function hwObserveTheme() {
    if (HW_THEME_OBS || !window.MutationObserver) return;
    HW_THEME_OBS = new MutationObserver(function () { hwRedrawAll(); });
    try { HW_THEME_OBS.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); } catch (e) { }
  }
  function hwRegister(c) {
    if (HW_CVS.indexOf(c) < 0) HW_CVS.push(c);
    hwObserveTheme();
    if (!HW_RO && window.ResizeObserver) { HW_RO = new ResizeObserver(function (es) { es.forEach(function (en) { var x = en.target; if (x._redraw && x.offsetWidth) x._redraw(); }); }); }
    try { if (HW_RO) HW_RO.observe(c); } catch (e) { }
  }
  function hwPenRecent() { return Date.now() - HW_PEN_T < 5000; }
  document.addEventListener("pointerdown", function (e) { if (e.pointerType === "pen") HW_PEN_T = Date.now(); }, true);
  function hwCSS() {
    if (document.getElementById("hwSetCSS")) return;
    var s = document.createElement("style"); s.id = "hwSetCSS";
    s.textContent = "html.hw-writing{-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important}";
    document.head.appendChild(s);
  }
  var HW = {
    data: {}, cid: null,
    init: function (cid) { this.cid = cid; this.data = jget(skey(cid, "hw"), {}); hwCSS(); },
    save: function () { jset(skey(this.cid, "hw"), this.data); },
    get: function (key) { return this.data[key] || []; },
    set: function (key, strokes) { this.data[key] = strokes; this.save(); },
    attach: function (canvas, key) {
      var self = this;
      canvas.dataset.key = key;
      var ctx = null, dpr = 1, RW = 0, RH = 0, rect = null, act = null;
      function ensure() {
        dpr = window.devicePixelRatio || 1;
        var r = canvas.getBoundingClientRect();
        if (!r.width) return false;
        RW = r.width; RH = r.height;
        var w = Math.max(1, Math.round(RW * dpr)), h = Math.max(1, Math.round(RH * dpr));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        ctx = canvas.getContext("2d");
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return true;
      }
      function drawStrokes() {
        if (!ensure()) return;
        var col = hwInk();
        ctx.clearRect(0, 0, RW, RH);
        ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineCap = "round"; ctx.lineJoin = "round";
        self.get(key).forEach(function (st) {
          if (!st || !st.length) return;
          if (st.length === 1) { ctx.beginPath(); ctx.arc(st[0][0] * RW, st[0][1] * RH, (st[0][2] || 2) / 2, 0, 7); ctx.fill(); return; }
          for (var i = 1; i < st.length - 1; i++) { quad(st[i - 1], st[i], st[i + 1]); }
          tailline(st[st.length - 2], st[st.length - 1]);
        });
      }
      function quad(a, b, c) {
        if (!ctx) return;
        var m1x = (a[0] + b[0]) / 2, m1y = (a[1] + b[1]) / 2, m2x = (b[0] + c[0]) / 2, m2y = (b[1] + c[1]) / 2;
        ctx.strokeStyle = hwInk(); ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = (b[2] || 2);
        ctx.beginPath(); ctx.moveTo(m1x * RW, m1y * RH); ctx.quadraticCurveTo(b[0] * RW, b[1] * RH, m2x * RW, m2y * RH); ctx.stroke();
      }
      function tailline(a, b) {
        if (!ctx) return;
        var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        ctx.strokeStyle = hwInk(); ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = (((a[2] || 2) + (b[2] || 2)) / 2);
        ctx.beginPath(); ctx.moveTo(mx * RW, my * RH); ctx.lineTo(b[0] * RW, b[1] * RH); ctx.stroke();
      }
      function dotOn(p) { if (!ctx) return; ctx.fillStyle = hwInk(); ctx.beginPath(); ctx.arc(p[0] * RW, p[1] * RH, (p[2] || 2) / 2, 0, 7); ctx.fill(); }
      function pos(e) { var p = (e.touches && e.touches[0]) || e; return [(p.clientX - rect.left) / rect.width, (p.clientY - rect.top) / rect.height, hwW(e)]; }
      function eraserOn() { return canvas.dataset.eraser === "1"; }
      function eraseAt(p) {
        self.data[key] = self.get(key).filter(function (st) {
          return !st.some(function (q) { return Math.abs(q[0] - p[0]) < 0.03 && Math.abs(q[1] - p[1]) < 0.05; });
        });
      }
      function scheduleSave() { if (HW_SAVE_T) clearTimeout(HW_SAVE_T); HW_SAVE_T = setTimeout(function () { self.save(); }, 400); }
      function down(e) {
        if (e.pointerType === "touch" && hwPenRecent()) return;
        if (!ensure()) return;
        rect = canvas.getBoundingClientRect();
        hwSetWriting(true);
        act = { pid: (e.pointerId != null ? e.pointerId : null), cur: null };
        var p = pos(e);
        if (eraserOn()) { eraseAt(p); scheduleSave(); drawStrokes(); return; }
        var cur = [p]; var arr = self.get(key).slice(); arr.push(cur); self.data[key] = arr; act.cur = cur; dotOn(p);
        window.addEventListener("pointermove", move, true);
        window.addEventListener("pointerup", end, true);
        window.addEventListener("pointercancel", end, true);
      }
      function move(e) {
        if (!act) return;
        if (act.pid != null && e.pointerId != null && e.pointerId !== act.pid) return;
        var evs = [e]; try { if (e.getCoalescedEvents) { var ce = e.getCoalescedEvents(); if (ce && ce.length) evs = ce; } } catch (x) { }
        for (var i = 0; i < evs.length; i++) {
          var p = pos(evs[i]);
          if (eraserOn()) { eraseAt(p); drawStrokes(); continue; }
          if (act.cur) { var _st = act.cur; _st.push(p); var _n = _st.length; if (_n >= 3) quad(_st[_n - 3], _st[_n - 2], _st[_n - 1]); }
        }
      }
      function end(e) {
        if (!act) return;
        if (act.pid != null && e && e.pointerId != null && e.pointerId !== act.pid) return;
        if (act.cur && act.cur.length >= 2) { try { tailline(act.cur[act.cur.length - 2], act.cur[act.cur.length - 1]); } catch (x) { } }
        act = null;
        window.removeEventListener("pointermove", move, true);
        window.removeEventListener("pointerup", end, true);
        window.removeEventListener("pointercancel", end, true);
        hwSetWriting(false);
        scheduleSave();
      }
      function setup() {
        canvas.addEventListener("pointerdown", down);
        canvas.addEventListener("touchstart", function (e) { try { e.preventDefault(); } catch (x) { } }, { passive: false });
        canvas.addEventListener("touchmove", function (e) { if (act) { try { e.preventDefault(); } catch (x) { } } }, { passive: false });
        canvas._redraw = drawStrokes;
        hwRegister(canvas);
        drawStrokes();
      }
      if ("IntersectionObserver" in window) {
        if (!HW_IO) {
          HW_IO = new IntersectionObserver(function (es) {
            es.forEach(function (en) { if (en.isIntersecting) { HW_IO.unobserve(en.target); var f = en.target.__hwSetup; if (f) { en.target.__hwSetup = null; f(); } } });
          }, { rootMargin: "500px 0px" });
        }
        canvas.__hwSetup = setup; HW_IO.observe(canvas);
      } else setup();
    },
    erase: function (key, p) {
      var arr = this.get(key).filter(function (st) {
        return !st.some(function (q) { return Math.abs(q[0] - p[0]) < 0.03 && Math.abs(q[1] - p[1]) < 0.05; });
      });
      this.data[key] = arr; this.save();
    },
    undo: function (key) { var arr = this.get(key); arr.pop(); this.data[key] = arr; this.save(); }
  };
  document.addEventListener("contextmenu", function (e) { if (window.__hwWriting) { try { e.preventDefault(); } catch (x) { } } }, true);
  document.addEventListener("selectstart", function (e) { if (window.__hwWriting) { try { e.preventDefault(); } catch (x) { } } }, true);
  window.addEventListener("pagehide", function () { if (HW_SAVE_T) { clearTimeout(HW_SAVE_T); HW_SAVE_T = null; HW.save(); } });
  document.addEventListener("visibilitychange", function () { if (document.hidden && HW_SAVE_T) { clearTimeout(HW_SAVE_T); HW_SAVE_T = null; HW.save(); } });

  function hwBox(cid, key, tall) {
    var box = el("div", "hwbox");
    var bar = el("div", "hwbar");
    bar.appendChild(el("span", "lbl", "✍️ 手写作答/批注（触控笔/手指）"));
    var bEr = el("button", "", "橡皮：关"), bUn = el("button", "", "撤销"), bCl = el("button", "", "清空");
    bar.appendChild(bEr); bar.appendChild(bUn); bar.appendChild(bCl);
    var cv = el("canvas", "hw" + (tall ? " tall" : ""));
    box.appendChild(bar); box.appendChild(cv);
    bEr.onclick = function () {
      var on = cv.dataset.eraser === "1"; cv.dataset.eraser = on ? "0" : "1";
      bEr.textContent = "橡皮：" + (on ? "关" : "开"); bEr.classList.toggle("on", !on);
    };
    bUn.onclick = function () { HW.undo(key); if (cv._redraw) cv._redraw(); };
    bCl.onclick = function () { if (confirm("清空本框手写？")) { HW.set(key, []); if (cv._redraw) cv._redraw(); } };
    setTimeout(function () { HW.attach(cv, key); }, 0);
    return box;
  }

  /* ================= error-cause selector ================= */
  function causeBox(cid, qid, onPick) {
    var box = el("div", "causes"); box.style.display = "none";
    box.appendChild(el("span", "lab", "错因："));
    var entry = wrongList(cid).filter(function (e) { return e.id === qid; })[0];
    CAUSES.forEach(function (c) {
      var b = el("button", "", c[1]);
      if (entry && entry.cause === c[0]) b.classList.add("on");
      b.onclick = function () {
        Array.prototype.forEach.call(box.querySelectorAll("button"), function (x) { x.classList.remove("on"); });
        b.classList.add("on");
        var arr = wrongList(cid);
        arr.forEach(function (e) { if (e.id === qid) e.cause = c[0]; });
        setWrong(cid, arr);
        if (onPick) onPick(c[0]);
      };
      box.appendChild(b);
    });
    return box;
  }

  function pptJump(cid, q) {
    if (!q || q.slide == null) return "";
    var si = +q.slide;
    if (si < 0) return "";
    var _base = location.pathname.indexOf("/teacher/") >= 0 ? "" : "teacher/";
    return ' <a class="ppt-jump" href="' + _base + 'ppt.html?ch=' + encodeURIComponent(cid) + "&slide=" + (si + 1) + "&back=" + encodeURIComponent(cid) + '" target="_blank" rel="noopener">📽 对应PPT</a>';
  }
  /* ================= MCQ ================= */
  function questionKnowledge(q, kind) {
    if (q && q.knowledge) return String(q.knowledge).replace(/\s+/g, " ").trim();
    if (q && q.guide) return "本题考查题干数据/公式的运用：先阅读“解题所需数据/公式”，再结合本页概念判断；作答后再对照解析理解为什么。";
    return "";
  }
  function renderMethodBlock(q, kind) {
    if (!CHAPTER_TEST_MODE) return null;
    var txt = questionKnowledge(q, kind);
    if (!txt) return null;
    var d = el("div", "q-method");
    d.innerHTML = "<b>🎯 本题考查知识点（学懂再做）：</b>" + esc(txt);
    return d;
  }
  function typePlanText(kind) {
    if (kind === "mcq") return "考查本章核心概念、分类、结构/机制、条件与计算结果的辨析。学习要求：能区分易混概念（如Km与Vmax、T态与R态、pI与pKa、协同与抑制），能说清每个选项对/错的原因，而不是只记答案。";
    if (kind === "judge") return "考查对定义、条件、因果关系和例外情况的准确理解，尤其注意“都、只、一定、不变”等绝对化表述。学习要求：不仅判断对错，还能指出错误表述错在哪里、需要加什么条件才正确。";
    if (kind === "fill") return "考查术语、数值、顺序、公式和关键结构的准确记忆与规范书写。学习要求：写规范全称/缩写、单位、顺序和关键词，不能只写模糊意思；多空题要逐空核对。";
    if (kind === "term") return "考查核心概念的定义、组成/结构、关键特征、功能/意义。学习要求：按“定义（属+种差）+组成/结构+功能/意义/例子”组织答案，踩准关键词。";
    if (kind === "short") return "考查机制、比较、因果链和分点表达能力。学习要求：先搭框架，再按“定义/机制—要点—例子/意义”分点作答，能用自己的话解释“为什么”，而不是背结论。";
    return "考查综合运用公式、实验/机制证据、分步推导和结论表达的能力。学习要求：写清已知/所求、原理/公式、推导步骤、单位/条件和结论；论述题要有“总—分—总”逻辑。";
  }
  function addTypePlan(box, kind) {
    if (!CHAPTER_TEST_MODE) return;
    var d = el("div", "type-plan");
    d.innerHTML = "<b>📚 本类题考查的知识点与学习要求：</b>" + esc(typePlanText(kind));
    box.appendChild(d);
  }
  function mcqAnswerLetters(q) {
    var raw = String((q && q.a) || "").trim().toUpperCase();
    var letters = raw.replace(/[^A-F]/g, "").split("").filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    var flagged = /多选|多项|不定项/.test(String((q && q.q) || ""));
    var looksMulti = /^[A-F](?:\s*[,，、;；\/]?\s*[A-F])+$/.test(raw) || /^[A-F]{2,}$/.test(raw);
    if (flagged) return letters.length ? letters.sort() : null;
    return (looksMulti && letters.length > 1) ? letters.sort() : null;
  }
  function mcqIsMulti(q) { return !!mcqAnswerLetters(q); }
  function mcqLetterList(q) { return mcqAnswerLetters(q) || []; }
  function appendPdfReq(box, q) {
    if (!box || !q || !q.pdfReq) return;
    var d = el("div", "pdfreq");
    d.innerHTML = "<b>📄 PDF原文字要求：</b>" + esc(q.pdfReq);
    box.appendChild(d);
  }
  function renderMCQ(cid, q, idx) {
    var box = el("div", "q"); box.id = "q_" + q.id;
    var multi = mcqIsMulti(q);
    if (multi) box.classList.add("multi-q");
    box.appendChild(el("p", "qq", "第 " + idx + " 题 " + esc(cleanOCR(q.q)) + (q.mod ? '<span class="src">[' + esc(cleanOCR(q.mod)) + "]</span>" : "") + pptJump(cid, q)));
    appendPdfReq(box, q);
    if (q.guide || q.formula) {
      var gd = el("details", "q-guide"); gd.open = true;
      gd.innerHTML = '<summary>📎 解题所需数据 / 公式</summary><div class="q-guidebody">' +
        (q.guide ? fmtAns(q.guide) : "") +
        (q.formula ? '<div class="q-formula"><b>公式：</b>' + fmtAns(q.formula) + "</div>" : "") + "</div>";
      box.appendChild(gd);
    }
    var mb0 = renderMethodBlock(q, "mcq"); if (mb0) box.appendChild(mb0);
    var opts = el("div", "mcq");
    q.o.forEach(function (o) {
      var letter = o.trim().charAt(0);
      var b = el("button", "mopt", esc(cleanOCR(o)));
      b.dataset.l = letter;
      if (multi) {
        b.onclick = function () {
          var on = !b.classList.contains("sel");
          b.classList.toggle("sel", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
          var res0 = box._res; if (res0 && res0.style.display !== "none") { res0.style.display = "none"; res0.innerHTML = ""; }
        };
      } else {
        b.onclick = function () { gradeMCQ(cid, q, box, letter); };
      }
      opts.appendChild(b);
    });
    if (multi) {
      var mh = el("div", "hint multi-hint", "多选题：可选多项，选好后点“提交答案”；不会选一个就判分。");
      box.appendChild(mh);
    }
    box.appendChild(opts);
    if (Array.isArray(q.optStructs) && q.optStructs.length) {
      var osb = el("div", "opt-structs");
      osb.innerHTML = "<b>🧪 选项化学结构 / 表达式（先比较，再作答）：</b><ul>" + q.optStructs.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>";
      box.appendChild(osb);
    }
    var res = el("div", "mres"); res.style.display = "none";
    if (multi) {
      var sub = el("button", "cp-opt multi-submit", "提交答案");
      sub.onclick = function () {
        var chosen = Array.prototype.map.call(box.querySelectorAll(".mopt.sel"), function (b) { return b.dataset.l; }).sort().join("");
        if (!chosen) { res.style.display = "block"; res.innerHTML = '<span class="no">请至少选择一项。</span>'; return; }
        gradeMCQMulti(cid, q, box, chosen);
      };
      box.appendChild(sub);
    }
    box.appendChild(res);
    var cb = causeBox(cid, q.id); box.appendChild(cb);
    box._cause = cb; box._res = res;
    restoreMCQView(cid, q, box);
    return box;
  }
  function restoreMCQView(cid, q, box) {
    var rec = mcqStore(cid)[q.id];
    if (!rec || rec.last == null || rec.last === "") return;
    var multi = mcqIsMulti(q);
    var chosen = String(rec.last);
    var correctArr = multi ? mcqLetterList(q) : [String(q.a).trim()];
    var chosenArr = multi ? chosen.split("").filter(Boolean).sort() : [chosen];
    var ok = multi ? (chosenArr.length === correctArr.length && chosenArr.every(function (x, i) { return x === correctArr[i]; })) : (chosen === correctArr[0]);
    Array.prototype.forEach.call(box.querySelectorAll(".mopt"), function (b) {
      b.classList.remove("right", "wrong", "sel");
      if (correctArr.indexOf(b.dataset.l) >= 0) b.classList.add("right");
      if (chosenArr.indexOf(b.dataset.l) >= 0 && correctArr.indexOf(b.dataset.l) < 0) b.classList.add("wrong");
      if (chosenArr.indexOf(b.dataset.l) >= 0) b.classList.add("sel");
    });
    var res = box._res; res.style.display = "block";
    var mh = '<div class="hint restore-hint">已恢复上次作答：你选了 ' + esc(chosen) + "</div>" +
      (ok ? '<span class="ok">✔ 正确</span>' : '<span class="no">✘ 错误</span>（正确答案：<b>' + esc(multi ? correctArr.join("、") : correctArr[0]) + "</b>）") +
      '<div class="q-exp"><b>解析</b><div class="anspts">' + fmtExp(q.e || "") + "</div></div>";
    if (q.oe && q.oe.length) {
      mh += '<div class="q-oe"><b>选项解析</b><ul>' + q.oe.map(function (x, i) {
        return "<li><b>" + String(q.o && q.o[i] ? q.o[i] : "").trim().charAt(0) + "</b>：" + esc(x) + "</li>";
      }).join("") + "</ul></div>";
    }
    res.innerHTML = mh;
    var rbtn = el("button", "cp-opt", "再做一次");
    rbtn.onclick = function () {
      Array.prototype.forEach.call(box.querySelectorAll(".mopt"), function (b) { b.classList.remove("sel", "right", "wrong"); b.setAttribute("aria-pressed", "false"); });
      res.style.display = "none"; res.innerHTML = "";
      box._cause.style.display = "none";
    };
    res.appendChild(rbtn);
    box._cause.style.display = ok ? "none" : "flex";
  }
  function gradeMCQMulti(cid, q, box, chosen) {
    var correctArr = mcqLetterList(q);
    var chosenArr = String(chosen || "").split("").filter(Boolean).sort();
    var correct = correctArr.join("");
    var ok = chosenArr.length === correctArr.length && chosenArr.every(function (x, i) { return x === correctArr[i]; });
    var store = mcqStore(cid);
    var rec = store[q.id] || { ok: 0, miss: 0 };
    rec.last = chosen;
    if (ok) { rec.ok++; rec.miss = Math.max(0, rec.miss - 1); } else { rec.miss++; rec.ok = Math.max(0, rec.ok - 1); }
    store[q.id] = rec; jset(skey(cid, "mcq"), store); touch(cid);
    Array.prototype.forEach.call(box.querySelectorAll(".mopt"), function (b) {
      b.classList.remove("right", "wrong");
      if (correctArr.indexOf(b.dataset.l) >= 0) b.classList.add("right");
      if (chosenArr.indexOf(b.dataset.l) >= 0 && correctArr.indexOf(b.dataset.l) < 0) b.classList.add("wrong");
    });
    var res = box._res; res.style.display = "block";
    var mh = (ok ? '<span class="ok">✔ 正确</span>' : '<span class="no">✘ 错误</span>（正确答案：<b>' + esc(correctArr.join("、")) + "</b>）") +
      '<div class="q-exp"><b>解析</b><div class="anspts">' + fmtExp(q.e || "") + "</div></div>";
    if (q.oe && q.oe.length) {
      mh += '<div class="q-oe"><b>选项解析</b><ul>' + q.oe.map(function (x, i) {
        return "<li><b>" + String(q.o && q.o[i] ? q.o[i] : "").trim().charAt(0) + "</b>：" + esc(x) + "</li>";
      }).join("") + "</ul></div>";
    }
    res.innerHTML = mh;
    var rbtn = el("button", "cp-opt", "再做一次");
    rbtn.onclick = function () {
      Array.prototype.forEach.call(box.querySelectorAll(".mopt"), function (b) { b.classList.remove("sel", "right", "wrong"); b.setAttribute("aria-pressed", "false"); });
      res.style.display = "none"; res.innerHTML = "";
      box._cause.style.display = "none";
    };
    res.appendChild(rbtn);
    box._cause.style.display = ok ? "none" : "flex";
    if (!ok) addWrong(cid, { id: q.id, type: "mcq", q: q.q, correct: correct, chosen: chosen, cause: "", ts: Date.now() });
    else clearWrong(cid, q.id);
    kpRecord(q.kpId || q.kp, ok);
    refreshMasteryViews();
    if (!ok) srsRate(q.id, 0); else if (srsGet(q.id)) srsRate(q.id, 2);
  }

  function buildFourAnalysis(q, chosen) {
    var correct = String(q.a || "").trim();
    function optText(letter) { var arr = q.o || []; for (var i = 0; i < arr.length; i++) if (String(arr[i]).trim().charAt(0) === String(letter)) return String(arr[i]).trim(); return String(letter); }
    function bare(t) { return String(t || "").replace(/^[A-D][.、．]\s*/, ""); }
    var hay = String(q.q || "") + " " + String(q.e || "");
    var topics = [
      [/竞争性抑制/, "竞争性抑制：Km增大、Vmax不变，增加底物可解除"],
      [/非竞争性抑制/, "非竞争性抑制：Km不变、Vmax降低"],
      [/反竞争性抑制/, "反竞争性抑制：Km和Vmax均降低，双倒数图平行"],
      [/双倒数|Lineweaver/i, "Lineweaver-Burk双倒数图：纵截距1/Vmax，横截距-1/Km"],
      [/米氏|Km/, "米氏方程与Km：v=Vmax[S]/(Km+[S])，Km是v=Vmax/2时的底物浓度"],
      [/全酶|辅酶|辅基/, "全酶=酶蛋白+辅助因子；辅酶结合松可透析，辅基结合紧不易透析"],
      [/比活力|活力单位|kcat|转换数/i, "酶活力：U为每分钟转化1μmol底物；比活力=U/mg蛋白；kcat为每活性中心单位时间转化数"],
      [/别构|协同/, "别构酶：效应物结合别构部位改变构象；正协同呈S形，K型改亲和力、V型改Vmax"],
      [/酶原/, "酶原激活：有限水解切除抑制肽段，暴露活性中心"],
      [/共价修饰|磷酸化|级联/, "共价修饰：磷酸化/去磷酸化、乙酰化等，常呈级联放大"],
      [/核酶/, "核酶：具催化功能的RNA，活性依赖RNA特定三维结构"],
      [/同工酶|LDH/i, "同工酶：催化同一反应但结构/性质不同；LDH由H/M亚基组成5种四聚体"],
      [/抗体酶/, "抗体酶：具催化活性的免疫球蛋白，用过渡态类似物诱导产生"],
      [/诱导酶|组成酶/, "诱导酶加诱导物后合成增加；组成酶经常表达"],
      [/维生素|VB|TPP|FAD|NAD|CoA|PLP|叶酸|生物素|硫辛酸/i, "维生素：记辅酶形式、功能、缺乏症三要素（如VB1→TPP→脚气病）"]
    ];
    var topic = "本题考点：" + (q.src || "生物化学知识要点");
    for (var ti = 0; ti < topics.length; ti++) if (topics[ti][0].test(hay)) { topic = "本题考点：" + topics[ti][1]; break; }
    var pitfall = "先圈出题干关键词（正确/错误/不属于），再对照正确选项与干扰项；不要只凭选项长短判断。";
    var pits = [
      [/竞争性抑制/, "易错：竞争性抑制不是Km不变；Km增大、Vmax不变，双倒数交于纵轴。"],
      [/非竞争性抑制/, "易错：非竞争性抑制Km不变而Vmax降低，增加底物不能解除。"],
      [/反竞争性抑制/, "易错：反竞争性抑制只结合ES，Km和Vmax都降低，双倒数两条线平行。"],
      [/米氏|Km/, "易错：Km不是最大速率时的底物浓度，而是v=Vmax/2时的底物浓度。"],
      [/全酶|辅基|辅酶/, "易错：辅酶结合松可透析；辅基结合紧不易透析；全酶必须含辅助因子。"],
      [/酶原/, "易错：酶原激活是有限水解，不是完全降解成氨基酸。"],
      [/别构|协同/, "易错：别构调节是非共价、可逆的；K型改亲和力，V型主要改Vmax。"],
      [/维生素/, "易错：辅酶形式与缺乏症要成对记；Vpp是烟酸（NAD+/NADP+），VB3泛酸对应CoA。"]
    ];
    for (var pi = 0; pi < pits.length; pi++) if (pits[pi][0].test(hay)) { pitfall = pits[pi][1]; break; }
    var opts = "";
    (q.o || []).forEach(function (o, i) {
      var L = String.fromCharCode(65 + i), txt = bare(o), ok = L === correct;
      var reason = "";
      if (q.oe && q.oe[i]) reason = q.oe[i];
      else if (ok) reason = q.e || "符合题干要求。";
      else reason = "不符合题干要求。正确表述应参照 " + correct + "：" + bare(optText(correct)) + "。";
      opts += "<li><b>" + L + (ok ? " ✔" : " ✘") + "</b> " + esc(txt) + "：" + esc(reason) + "</li>";
    });
    return '<div class="q-exp four-exp">' +
      '<div class="four-sec"><b>① 考点：</b>' + esc(topic.replace(/^本题考点：/, "")) + '</div>' +
      '<div class="four-sec"><b>② 解题依据：</b>' + esc(q.e || "见教材/PDF对应知识点。") + '</div>' +
      '<div class="four-sec"><b>③ 逐项分析：</b><ul>' + opts + '</ul></div>' +
      '<div class="four-sec"><b>④ 易错提醒：</b>' + esc(pitfall.replace(/^易错：/, "")) + '</div>' +
      (q.pdfReq ? '<div class="pdfreq"><b>📄 PDF原文字要求：</b>' + esc(q.pdfReq) + '</div>' : '') +
      (q.teachKey ? '<div class="pdfreq"><a href="#teach-' + esc(q.teachKey) + '">📚 没看懂？点这里看「' + esc(q.teachKey) + '」知识点精讲</a></div>' : '') +
      '</div>';
  }
  function gradeMCQ(cid, q, box, chosen) {
    var correct = String(q.a).trim();
    var ok = chosen === correct;
    var store = mcqStore(cid);
    var rec = store[q.id] || { ok: 0, miss: 0 };
    rec.last = chosen;
    if (ok) { rec.ok++; rec.miss = Math.max(0, rec.miss - 1); } else { rec.miss++; rec.ok = Math.max(0, rec.ok - 1); }
    store[q.id] = rec; jset(skey(cid, "mcq"), store); touch(cid);

    Array.prototype.forEach.call(box.querySelectorAll(".mopt"), function (b) {
      b.classList.remove("sel", "right", "wrong");
      if (b.dataset.l === chosen) b.classList.add(ok ? "right" : "wrong");
      if (!ok && b.dataset.l === correct) b.classList.add("right");
      if (b.dataset.l === chosen) b.classList.add("sel");
    });
    var res = box._res; res.style.display = "block";
    function optText(letter) { var arr = q.o || []; for (var i = 0; i < arr.length; i++) if (String(arr[i]).trim().charAt(0) === String(letter)) return String(arr[i]).trim(); return String(letter); }
    var mh = (ok ? '<span class="ok">✔ 回答正确</span>' : '<span class="no">✘ 回答错误</span>') +
      '<div class="q-exp"><div><b>你的选择：</b>' + esc(optText(chosen)) + '</div><div><b>正确答案：</b>' + esc(optText(correct)) + '</div>' + buildFourAnalysis(q, chosen) + '</div>';
    if (q.oe && q.oe.length) {
      mh += '<div class="q-oe"><b>选项解析</b><ul>' + q.oe.map(function (x, i) {
        return "<li><b>" + String(q.o && q.o[i] ? q.o[i] : "").trim().charAt(0) + "</b>：" + esc(x) + "</li>";
      }).join("") + "</ul></div>";
    }
    res.innerHTML = mh;
    if (!ok) {
      var rbtn = el("button", "cp-opt", "再做一次");
      rbtn.onclick = function () {
        Array.prototype.forEach.call(box.querySelectorAll(".mopt"), function (b) { b.classList.remove("sel", "right", "wrong"); });
        res.style.display = "none"; res.innerHTML = "";
        box._cause.style.display = "none";
      };
      res.appendChild(rbtn);
    }
    box._cause.style.display = ok ? "none" : "flex";
    if (!ok) {
      addWrong(cid, { id: q.id, type: "mcq", q: q.q, correct: correct, chosen: chosen, cause: "", ts: Date.now() });
    } else {
      clearWrong(cid, q.id);
    }
    kpRecord(q.kpId || q.kp, ok);
    refreshMasteryViews();
    if (!ok) srsRate(q.id, 0); else if (srsGet(q.id)) srsRate(q.id, 2);
  }

  /* ================= 判断题 ================= */
  function renderJudge(cid, q, idx) {
    var box = el("div", "q"); box.id = "q_" + q.id;
    box.appendChild(el("p", "qq", "第 " + idx + " 题（判断对错） " + esc(cleanOCR(q.q)) + pptJump(cid, q)));
    appendPdfReq(box, q);
    var mbj = renderMethodBlock(q, "judge"); if (mbj) box.appendChild(mbj);
    var opts = el("div", "mcq");
    ["对", "错"].forEach(function (v) {
      var b = el("button", "mopt", v); b.dataset.l = v;
      b.onclick = function () { gradeJudge(cid, q, box, v); };
      opts.appendChild(b);
    });
    box.appendChild(opts);
    var res = el("div", "mres"); res.style.display = "none"; box.appendChild(res);
    var cb = causeBox(cid, q.id); box.appendChild(cb);
    box._cause = cb; box._res = res;
    restoreJudgeView(cid, q, box);
    return box;
  }
  function restoreJudgeView(cid, q, box) {
    var rec = judgeStore(cid)[q.id];
    if (!rec || rec.last == null || rec.last === "") return;
    var chosen = String(rec.last), correct = String(q.a).trim(), ok = chosen === correct;
    Array.prototype.forEach.call(box.querySelectorAll(".mopt"), function (b) {
      b.classList.remove("right", "wrong", "sel");
      if (b.dataset.l === chosen) b.classList.add(ok ? "right" : "wrong");
      if (!ok && b.dataset.l === correct) b.classList.add("right");
      if (b.dataset.l === chosen) b.classList.add("sel");
    });
    var res = box._res; res.style.display = "block";
    res.innerHTML = '<div class="hint restore-hint">已恢复上次作答：你选了 ' + esc(chosen) + "</div>" +
      (ok ? '<span class="ok">✔ 正确</span>' : '<span class="no">✘ 错误</span>（正确答案：<b>' + esc(correct) + "</b>）") +
      '<div class="q-exp"><b>解析</b><div class="anspts">' + fmtExp(q.e || "") + "</div></div>";
    box._cause.style.display = ok ? "none" : "flex";
  }
  function gradeJudge(cid, q, box, chosen) {
    var correct = String(q.a).trim();
    var ok = chosen === correct;
    var store = judgeStore(cid);
    var rec = store[q.id] || { ok: 0, miss: 0 };
    rec.last = chosen;
    if (ok) { rec.ok++; rec.miss = Math.max(0, rec.miss - 1); } else { rec.miss++; rec.ok = Math.max(0, rec.ok - 1); }
    store[q.id] = rec; jset(skey(cid, "judge"), store); touch(cid);
    Array.prototype.forEach.call(box.querySelectorAll(".mopt"), function (b) {
      b.classList.remove("sel", "right", "wrong");
      if (b.dataset.l === chosen) b.classList.add(ok ? "right" : "wrong");
      if (!ok && b.dataset.l === correct) b.classList.add("right");
      if (b.dataset.l === chosen) b.classList.add("sel");
    });
    var res = box._res; res.style.display = "block";
    res.innerHTML = (ok ? '<span class="ok">✔ 正确</span>' : '<span class="no">✘ 错误</span>（正确答案：<b>' + esc(correct) + "</b>）") +
      '<div class="q-exp"><b>解析</b><div class="anspts">' + fmtExp(q.e || "") + "</div></div>";
    box._cause.style.display = ok ? "none" : "flex";
    if (!ok) addWrong(cid, { id: q.id, type: "judge", q: q.q, correct: correct, chosen: chosen, cause: "", ts: Date.now() });
    else clearWrong(cid, q.id);
    kpRecord(q.kpId || q.kp, ok);
    refreshMasteryViews();
    if (!ok) srsRate(q.id, 0); else if (srsGet(q.id)) srsRate(q.id, 2);
  }

  /* ================= fill ================= */
  function renderFill(cid, q, idx) {
    var box = el("div", "q"); box.id = "q_" + q.id;
    box.appendChild(el("p", "qq", "第 " + idx + " 题 " + esc(cleanOCR(q.q)) + pptJump(cid, q)));
    appendPdfReq(box, q);
    var mbf = renderMethodBlock(q, "fill"); if (mbf) box.appendChild(mbf);
    var inp = el("input", "ans"); inp.placeholder = "输入答案（多个空用逗号分隔）"; box.appendChild(inp); box.appendChild(attachVoice(cid, inp));
    var bar = el("div", "self");
    var bChk = el("button", "ok", "检查"), bShow = el("button", "", "显示答案");
    bar.appendChild(bChk); bar.appendChild(bShow); box.appendChild(bar);
    var det = el("details", "sol");
    det.innerHTML = '<summary>参考答案</summary><div class="ansbox"><b>' + esc(cleanOCR(q.a)) + "</b></div>" +
      (q.e ? '<div class="q-exp"><b>解析</b><div class="anspts">' + fmtExp(q.e) + "</div></div>" : "");
    box.appendChild(det);
    var res = el("div", "mres"); res.style.display = "none"; box.appendChild(res);
    var cb = causeBox(cid, q.id); box.appendChild(cb);
    box.appendChild(hwBox(cid, q.id));

    box._check = function () {
      var ok = fuzzyMatch(q.a, inp.value);
      var store = fillStore(cid); var rec = store[q.id] || { ok: 0, miss: 0 };
      rec.last = inp.value;
      if (ok) { rec.ok++; rec.miss = Math.max(0, rec.miss - 1); } else { rec.miss++; rec.ok = Math.max(0, rec.ok - 1); }
      store[q.id] = rec; jset(skey(cid, "fill"), store); touch(cid);
      inp.classList.remove("right", "wrong"); inp.classList.add(ok ? "right" : "wrong");
      res.style.display = "block";
      res.innerHTML = (ok ? '<span class="ok">✔ 正确</span>' : '<span class="no">✘ 与参考答案不完全一致</span>，可点“显示答案”核对。') +
        (q.e ? '<div class="q-exp"><b>解析</b><div class="anspts">' + fmtExp(q.e) + "</div></div>" : "");
      cb.style.display = ok ? "none" : "flex";
      if (ok) { clearWrong(cid, q.id); } else { addWrong(cid, { id: q.id, type: "fill", q: q.q, correct: q.a, chosen: inp.value, cause: "", ts: Date.now() }); }
      kpRecord(q.kpId || q.kp, ok);
      refreshMasteryViews();
      if (!ok) srsRate(q.id, 0); else if (srsGet(q.id)) srsRate(q.id, 2);
    };
    bChk.onclick = box._check;
    bShow.onclick = function () { det.open = true; };
    (function () {
      var rec = fillStore(cid)[q.id];
      if (!rec || rec.last == null || rec.last === "") return;
      inp.value = String(rec.last);
      var ok = fuzzyMatch(q.a, inp.value);
      inp.classList.remove("right", "wrong"); inp.classList.add(ok ? "right" : "wrong");
      res.style.display = "block";
      res.innerHTML = '<div class="hint restore-hint">已恢复上次作答：' + esc(inp.value) + "</div>" +
        (ok ? '<span class="ok">✔ 正确</span>' : '<span class="no">✘ 与参考答案不完全一致</span>，可点“显示答案”核对。') +
        (q.e ? '<div class="q-exp"><b>解析</b><div class="anspts">' + fmtExp(q.e) + "</div></div>" : "");
      cb.style.display = ok ? "none" : "flex";
    })();
    return box;
  }

  /* ================= self-assessed (short/calc/term) ================= */
  function renderSelf(cid, q, idx, kind) {
    var box = el("div", "q"); box.id = "q_" + q.id;
    var title, answerHTML, kps = "";
    if (kind === "term") {
      title = "名词解释 " + idx + "：" + esc(cleanOCR(q.term));
      answerHTML = "<b>标准定义：</b><div class=\"anspts\">" + fmtAns(q.def) + "</div>";
      kps = q.kps || "";
    } else {
      title = (kind === "short" ? "简答题 " : "论述/推导 ") + idx + "：" + esc(cleanOCR(q.q)) +
        (q.src ? ' <span class="src">[' + esc(cleanOCR(q.src)) + ']</span>' : "");
      answerHTML = "<b>参考答案：</b><div class=\"anspts\">" + fmtAns(kind === "calc" ? (q.steps || q.a) : q.a) + "</div>";
      kps = q.kps || "";
      if (q.e) answerHTML += '<div class="q-exp"><b>解析</b><div class="anspts">' + fmtExp(q.e) + "</div></div>";
    }
    box.appendChild(el("p", "qq", title + pptJump(cid, q)));
    appendPdfReq(box, q);
    if (q.guide || q.formula) {
      var gd = el("details", "cp-guide");
      gd.open = true;
      gd.innerHTML = "<summary>📖 解题所需知识 / 公式</summary><div class='cp-guidebody'>" + (q.guide ? fmtAns(q.guide) : "") + (q.formula ? "<div style='margin-top:6px'><b>公式/关系式：</b><br>" + fmtAns(q.formula) + "</div>" : "") + "</div>";
      box.appendChild(gd);
    }
    var mbs = renderMethodBlock(q, kind); if (mbs) box.appendChild(mbs);
    if (q.img) { var qimg = el("img", "q-img"); qimg.src = q.img; qimg.alt = "题目配图"; qimg.loading = "lazy"; box.appendChild(qimg); }
    var ta = el("textarea", "ta");
    ta.placeholder = (kind === "term")
      ? "在此用键盘输入你的定义（先自己写，再展开标准定义核对；内容会自动保存）"
      : "在此用键盘输入你的答案要点（先自己写，再展开参考答案核对；内容会自动保存）";
    ta.rows = 5;
    ta.value = textStore(cid)[q.id] || "";
    ta.addEventListener("input", function () { saveText(cid, q.id, ta.value); });
    box.appendChild(ta);
    box.appendChild(attachVoice(cid, ta));
    var tbar = el("div", "self");
    var bClr = el("button", "", "清空输入");
    bClr.onclick = function () { if (confirm("清空已输入的答案？")) { ta.value = ""; saveText(cid, q.id, ""); } };
    tbar.appendChild(bClr);
    box.appendChild(tbar);
    var det = el("details", "sol");
    det.innerHTML = '<summary>参考答案 / 踩分点</summary><div class="ansbox">' + answerHTML + "</div>" +
      (kps ? '<div class="kps">踩分点：' + fmtAns(kps) + "</div>" : "");
    box.appendChild(det);
    var bar = el("div", "self");
    var bOk = el("button", "ok", "✓ 我会（掌握）"), bNo = el("button", "no", "✗ 我不会");
    bar.appendChild(bOk); bar.appendChild(bNo); box.appendChild(bar);
    var cb = causeBox(cid, q.id); box.appendChild(cb);
    box.appendChild(hwBox(cid, q.id, kind !== "term"));

    function mark(state) {
      var store = selfStore(cid); var rec = store[q.id] || { ok: 0, miss: 0 };
      if (state === "ok") { rec.ok++; rec.miss = Math.max(0, rec.miss - 1); } else { rec.miss++; rec.ok = Math.max(0, rec.ok - 1); }
      rec.state = state; store[q.id] = rec; jset(skey(cid, "self"), store); touch(cid);
      bOk.classList.toggle("on", state === "ok"); bNo.classList.toggle("on", state === "no");
      cb.style.display = state === "no" ? "flex" : "none";
      if (state === "no") {
        addWrong(cid, { id: q.id, type: kind, q: (kind === "term" ? q.term : q.q), correct: (kind === "term" ? q.def : (kind === "calc" ? (q.a || q.steps) : q.a)), chosen: "(自评不会)", cause: "", ts: Date.now() });
      } else { clearWrong(cid, q.id); }
      kpRecord(q.kpId || q.kp, state === "ok");
      refreshMasteryViews();
      if (state === "no") srsRate(q.id, 0); else if (srsGet(q.id)) srsRate(q.id, 2);
    }
    bOk.onclick = function () { mark("ok"); };
    bNo.onclick = function () { mark("no"); };
    var st = selfStore(cid)[q.id];
    if (st && st.state) { bOk.classList.toggle("on", st.state === "ok"); bNo.classList.toggle("on", st.state === "no"); if (st.state === "no") cb.style.display = "flex"; }
    return box;
  }

  /* ================= stats ================= */
  function chapterStats(cid, ch) {
    var seen = seenStore(cid);
    var totalSlides = 0; ch.modules.forEach(function (m) { totalSlides += m.slides.length; });
    var seenN = 0; ch.modules.forEach(function (m) { m.slides.forEach(function (s) { if (seen[cid + "_s" + m.i + "_" + s.i]) seenN++; }); });
    var mc = mcqStore(cid), fi = fillStore(cid), se = selfStore(cid);
    var ok = 0, miss = 0;
    [mc, judgeStore(cid), fi, se].forEach(function (st) { Object.keys(st).forEach(function (k) { ok += st[k].ok || 0; miss += st[k].miss || 0; }); });
    var wb = wrongList(cid);
    return { slides: totalSlides, seen: seenN, ok: ok, miss: miss, wrong: wb.length,
             rate: (ok + miss) ? Math.round(ok * 100 / (ok + miss)) : null };
  }

  function renderStats(cid, ch, host) {
    var s = chapterStats(cid, ch);
    host.innerHTML =
      '<h3 style="margin-top:0">📊 本章学习统计</h3>' +
      '<p><span class="pill">概念页 ' + s.seen + "/" + s.slides + '</span>' +
      '<span class="pill">答对 ' + s.ok + '</span>' +
      '<span class="pill">答错 ' + s.miss + '</span>' +
      '<span class="pill">正确率 ' + (s.rate == null ? "—" : s.rate + "%") + '</span>' +
      '<span class="pill">错题本 ' + s.wrong + " 题</span></p>";
  }

  /* ================= wrong book (chapter drawer) ================= */
  function allQuestionMap(ch) {
    var qmap = {};
    ["mcq", "judge", "fill", "short", "calc", "term"].forEach(function (k) {
      (ch[k] || []).forEach(function (q) { qmap[q.id] = q; });
    });
    (ch.bank || []).forEach(function (q) { qmap[q.id] = q; });
    ((ch.modules && ch.modules[0] && ch.modules[0].slides) || []).forEach(function (sl) {
      if (sl.check) qmap[sl.check.id] = sl.check;
      if (sl.exam) qmap[sl.exam.id] = sl.exam;
      (sl.quiz || []).forEach(function (q) { qmap[q.id] = q; });
    });
    return qmap;
  }

  function wrongItem(cid, e, q, onRemoved) {
    var item = el("div", "wb-entry");
    item.innerHTML = '<div class="wq">' + esc(e.q) + '<span class="pill">' + esc(e.type) + "</span>" +
      (e.cause ? '<span class="cause-tag">' + esc((CAUSES.filter(function (c) { return c[0] === e.cause; })[0] || ["", "其他"])[1]) + "</span>" : "") + "</div>";
    var act = el("div", "act");
    var br = el("button", "", "重做本题");
    var bm = el("button", "", "标记已掌握");
    var redo = el("div", "wb-redo");
    redo.style.display = "none";
    var rfb = el("div", "cp-fb");
    function clear() { clearWrong(cid, e.id); if (onRemoved) onRemoved(item); }
    var wrongMulti = null;
    if (q) wrongMulti = mcqAnswerLetters(q);
    if (!wrongMulti) {
      var cc = String(e.correct || "").toUpperCase().replace(/[^A-F]/g, "");
      if (cc.length > 1) wrongMulti = cc.split("").filter(function (x, i, a) { return a.indexOf(x) === i; }).sort();
    }
    function correctDisplay() {
      var cd = e.correct;
      if (wrongMulti) {
        return wrongMulti.map(function (l) {
          var hit = q && q.o ? q.o.filter(function (o) { return String(o).trim().charAt(0) === l; })[0] : null;
          return hit || l;
        }).join("；");
      }
      if (q && q.o) {
        var hit = q.o.filter(function (o) { return String(o).trim().charAt(0) === String(cd).trim(); })[0];
        if (hit) cd = hit;
      }
      return cd;
    }
    function reveal(ok) {
      var ans = correctDisplay();
      var html = (ok === true ? '<span class="ok">✔ 正确，已从错题本移除</span>' :
        ok === false ? '<span class="no">✘ 错误，请对照答案解析后再做一次</span>' : '<b>参考答案</b>') +
        '<div class="anspts" style="margin-top:4px"><b>答案：</b>' + fmtAns(ans) + "</div>";
      if (q && q.e) html += '<div class="q-exp"><b>解析</b><div class="anspts">' + fmtExp(q.e) + "</div></div>";
      if (q && q.oe && q.oe.length) {
        html += '<div class="cp-oe"><b>选项解析</b><ul>' + q.oe.map(function (x, i) {
          return "<li><b>" + String(q.o && q.o[i] ? q.o[i] : "").trim().charAt(0) + "</b>：" + esc(x) + "</li>";
        }).join("") + "</ul></div>";
      }
      rfb.innerHTML = html;
      if (ok === true) { clear(); item.classList.add("done"); br.disabled = true; bm.disabled = true; }
    }
    var built = false;
    function build() {
      if (built) return; built = true;
      var opts = (q && q.o) ? q.o : (e.type === "judge" ? ["对", "错"] : null);
      if (opts && wrongMulti) {
        redo.appendChild(el("div", "hint multi-hint", "多选题：选好多项后点“提交答案”。"));
        opts.forEach(function (o) {
          var ob = el("button", "mopt", esc(cleanOCR(o)));
          ob.style.cssText = "display:inline-block;margin:4px 6px 4px 0;width:auto";
          ob.dataset.l = String(o).trim().charAt(0);
          ob.onclick = function () { ob.classList.toggle("sel"); };
          redo.appendChild(ob);
        });
        var msub = el("button", "ok", "提交答案"); msub.style.cssText = "width:auto;margin:4px 0;display:block";
        msub.onclick = function () {
          var chosen = Array.prototype.map.call(redo.querySelectorAll(".mopt.sel"), function (b) { return b.dataset.l; }).sort().join("");
          if (!chosen) { rfb.innerHTML = '<span class="no">请至少选择一项。</span>'; return; }
          reveal(chosen === wrongMulti.slice().sort().join(""));
        };
        redo.appendChild(msub);
      } else if (opts) {
        opts.forEach(function (o) {
          var ob = el("button", "mopt", esc(cleanOCR(o)));
          ob.style.cssText = "display:inline-block;margin:4px 6px 4px 0;width:auto";
          ob.onclick = function () {
            var chosen = e.type === "judge" ? o.trim() : o.trim().charAt(0);
            reveal(chosen === String(e.correct).trim());
          };
          redo.appendChild(ob);
        });
      } else if (e.type === "fill") {
        var inp = el("input", "ans"); inp.placeholder = "重新输入答案"; inp.style.cssText = "display:block;width:100%;margin:6px 0";
        redo.appendChild(inp);
        var ib = el("button", "ok", "检查"); ib.style.cssText = "width:auto;margin:4px 0";
        ib.onclick = function () { reveal(fuzzyMatch(e.correct, inp.value)); };
        redo.appendChild(ib);
      } else {
        var ta = el("textarea", "ta"); ta.rows = 4; ta.placeholder = "重新写出答案要点"; ta.style.cssText = "display:block;width:100%;margin:6px 0";
        redo.appendChild(ta);
        var sb = el("button", "ok", "提交并查看答案解析"); sb.style.cssText = "width:auto;margin:4px 6px 4px 0";
        sb.onclick = function () { reveal(null); };
        var mb = el("button", "ok", "我会了，移出"); mb.style.cssText = "width:auto;margin:4px 0";
        mb.onclick = function () { reveal(true); };
        redo.appendChild(sb); redo.appendChild(mb);
      }
      rfb.innerHTML = '<div class="hint">先自己重做，再点选项/提交查看答案。</div>';
      redo.appendChild(rfb);
    }
    br.onclick = function () {
      var on = redo.style.display === "none";
      if (on) build();
      redo.style.display = on ? "block" : "none";
      br.textContent = on ? "收起重做" : "重做本题";
    };
    bm.onclick = function () { clear(); item.remove(); };
    act.appendChild(br); act.appendChild(bm); item.appendChild(act);
    item.appendChild(redo);
    return item;
  }

  function refreshWrongFab() {
    var b = document.getElementById("wrongFabBtn"), cid = window.__wrongFabCid;
    if (b && cid) b.textContent = "📕 错题本（" + wrongList(cid).length + "）";
  }
  function ensureWrongFab(cid, ch) {
    window.__wrongFabCid = cid; window.__wrongFabCh = ch;
    var b = document.getElementById("wrongFabBtn");
    if (!b) {
      b = el("button", "wrong-fab", "📕 错题本"); b.id = "wrongFabBtn";
      b.style.cssText = "position:fixed;right:12px;top:64px;z-index:1400;background:#1f5c8b;color:#fff;border:0;border-radius:22px;padding:10px 15px;box-shadow:0 6px 18px #1f5c8b55;cursor:pointer;font:inherit;font-size:13.5px";
      b.onclick = function () { openWrongDrawer(window.__wrongFabCid, window.__wrongFabCh); };
      document.body.appendChild(b);
    }
    refreshWrongFab();
  }
  function openWrongDrawer(cid, ch) {
    var old = document.getElementById("wbd"); if (old) old.remove();
    var d = el("div", "statsbox"); d.id = "wbd";
    d.style.cssText = "position:fixed;top:0;right:0;bottom:0;width:min(440px,94vw);overflow:auto;z-index:1500;box-shadow:-4px 0 16px rgba(0,0,0,.18);border-radius:0;margin:0";
    var head = el("div", "");
    head.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><b style="color:var(--blue)">📕 本章错题本</b><button class="navbtn" style="width:auto;margin:0" id="wbClose">关闭</button></div>';
    d.appendChild(head);
    var list = wrongList(cid);
    var qmap = allQuestionMap(ch);
    d.appendChild(el("p", "hint", "先自己重做，再展开答案；不会显示你上次的错误选项。答对后自动移出。"));
    if (!list.length) { d.appendChild(el("p", "empty", "暂无错题，继续加油！")); }
    else {
      var count = el("p", "hint", "共 " + list.length + " 题。");
      d.appendChild(count);
      list.slice().reverse().forEach(function (e) {
        d.appendChild(wrongItem(cid, e, qmap[e.id], function (item) { item.remove(); count.textContent = "共 " + wrongList(cid).length + " 题。"; }));
      });
    }
    document.body.appendChild(d);
    document.body.classList.add("wrong-open");
    var _fab = document.getElementById("wrongFabBtn"); if (_fab) _fab.style.display = "none";
    document.getElementById("wbClose").onclick = function () { d.remove(); document.body.classList.remove("wrong-open"); var _f = document.getElementById("wrongFabBtn"); if (_f) _f.style.display = "block"; };
  }

  /* ================= backup / restore ================= */
  function backupChapter(cid) {
    var out = {};
    ["mcq", "judge", "fill", "self", "seen", "text", "wrong", "hw", "last"].forEach(function (k) {
      var v = jget(skey(cid, k), null); if (v != null) out[skey(cid, k)] = v;
    });
    var blob = new Blob([JSON.stringify({ v: 1, cid: cid, data: out }, null, 1)], { type: "application/json" });
    var a = el("a"); a.href = URL.createObjectURL(blob); a.download = cid + "-backup.json"; a.click();
  }
  function restoreFile(cid, file) {
    var r = new FileReader();
    r.onload = function () {
      try {
        var obj = JSON.parse(r.result); var d = obj.data || obj;
        Object.keys(d).forEach(function (k) { if (k.indexOf(PREFIX) === 0) jset(k, d[k]); });
        alert("恢复成功，页面将刷新。"); location.reload();
      } catch (e) { alert("文件解析失败：" + e.message); }
    };
    r.readAsText(file);
  }

  /* ================= export PDF (questions + student answers) ================= */
  var PRINT_CSS =
    "*{box-sizing:border-box}" +
    "body{font-family:'Microsoft YaHei','PingFang SC',sans-serif;color:#111;font-size:12px;line-height:1.65;margin:0}" +
    "h1{font-size:20px;color:#1f5c8b;border-bottom:2px solid #1f5c8b;padding-bottom:6px;margin:0 0 6px}" +
    "h2{font-size:16px;color:#7a2a24;border-left:5px solid #c0392b;padding-left:8px;margin:0 0 8px}" +
    "h3{font-size:13.5px;color:#1f5c8b;margin:14px 0 6px}" +
    ".meta{color:#666;font-size:11px;margin:4px 0 14px}" +
    "section.module{page-break-before:always}" +
    "section.module:first-of-type{page-break-before:avoid}" +
    ".q{border:1px solid #ccc;border-radius:6px;padding:8px 10px;margin:8px 0;page-break-inside:avoid}" +
    ".qt{font-weight:700;margin-bottom:4px}" +
    ".opts{margin:2px 0 4px}" +
    ".stu{color:#0a6b2e;margin-top:3px}" +
    ".ans{color:#b0301f;margin-top:3px}" +
    ".exp{color:#555;font-size:11px;margin-top:3px}" +
    ".hwimg{max-width:100%;border:1px solid #ddd;border-radius:4px;margin-top:4px}" +
    "@media print{@page{size:A4;margin:14mm}}";

  function strokesToDataURL(strokes, w, h) {
    if (!strokes || !strokes.length) return null;
    var cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    var ctx = cv.getContext("2d");
    ctx.fillStyle = "#fffdf7"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#1a2b45"; ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.lineJoin = "round";
    strokes.forEach(function (st) {
      if (!st.length) return;
      if (st.length === 1) { ctx.beginPath(); ctx.arc(st[0][0] * w, st[0][1] * h, 1.6, 0, 7); ctx.fill(); return; }
      ctx.beginPath();
      st.forEach(function (p, i) { var x = p[0] * w, y = p[1] * h; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke();
    });
    return cv.toDataURL("image/png");
  }

  function buildChapterDoc(cid, ch) {
    var mc = mcqStore(cid), fi = fillStore(cid), se = selfStore(cid), tx = textStore(cid), jg = judgeStore(cid);
    var hw = jget(skey(cid, "hw"), {});
    var P = [];
    P.push('<h1>' + esc(ch.title) + '</h1>');
    P.push('<p class="meta">题目与我的作答 ｜ 导出时间：' + esc(new Date().toLocaleString("zh-CN")) + '</p>');
    ch.modules.forEach(function (m) {
      P.push('<section class="module">');
      P.push('<h2>' + esc(m.name) + '</h2>');
      if (m.mcq && m.mcq.length) {
        P.push('<h3>一、选择题</h3>');
        m.mcq.forEach(function (q, i) {
          var rec = mc[q.id] || {};
          P.push('<div class="q"><div class="qt">' + (i + 1) + '. ' + esc(cleanOCR(q.q)) + '</div>');
          P.push('<div class="opts">' + q.o.map(function (o) { return '<div>' + esc(cleanOCR(o)) + '</div>'; }).join('') + '</div>');
          P.push('<div class="stu">我的作答：<b>' + esc(rec.last || "（未作答）") + '</b></div>');
          P.push('<div class="ans">正确答案：<div class="anspts">' + fmtAns(q.a) + '</div></div>');
          if (q.e) P.push('<div class="exp">解析：' + esc(cleanOCR(q.e)) + '</div>');
          var im = strokesToDataURL(hw[q.id], 900, 150);
          if (im) P.push('<img class="hwimg" src="' + im + '">');
          P.push('</div>');
        });
      }
      if (m.judge && m.judge.length) {
        P.push('<h3>二、判断题</h3>');
        m.judge.forEach(function (q, i) {
          var rec = jg[q.id] || {};
          P.push('<div class="q"><div class="qt">' + (i + 1) + '. ' + esc(cleanOCR(q.q)) + '</div>');
          P.push('<div class="stu">我的作答：<b>' + esc(rec.last || "（未作答）") + '</b></div>');
          P.push('<div class="ans">正确答案：<div class="anspts">' + fmtAns(q.a) + '</div></div>');
          if (q.e) P.push('<div class="exp">解析：' + esc(cleanOCR(q.e)) + '</div>');
          P.push('</div>');
        });
      }
      if (m.fill && m.fill.length) {
        P.push('<h3>三、填空题</h3>');
        m.fill.forEach(function (q, i) {
          var rec = fi[q.id] || {};
          P.push('<div class="q"><div class="qt">' + (i + 1) + '. ' + esc(cleanOCR(q.q)) + '</div>');
          P.push('<div class="stu">我的作答：<b>' + esc(rec.last || tx[q.id] || "（未作答）") + '</b></div>');
          P.push('<div class="ans">参考答案：<div class="anspts">' + fmtAns(q.a) + '</div></div>');
          var im = strokesToDataURL(hw[q.id], 900, 150);
          if (im) P.push('<img class="hwimg" src="' + im + '">');
          P.push('</div>');
        });
      }
      function selfSec(title, arr, kind) {
        if (!arr || !arr.length) return;
        P.push('<h3>' + title + '</h3>');
        arr.forEach(function (q, i) {
          var st = se[q.id] || {};
          var qtext = kind === "term" ? q.term : q.q;
          var ans = kind === "term" ? q.def : (kind === "calc" ? (q.steps || q.a) : q.a);
          P.push('<div class="q"><div class="qt">' + (i + 1) + '. ' + esc(qtext) + '</div>');
          P.push('<div class="stu">我的作答：<br>' + esc(tx[q.id] || "（未作答）").replace(/\n/g, "<br>") + '</div>');
          P.push('<div class="stu">自评：' + (st.state === "ok" ? "会" : st.state === "no" ? "不会" : "未评") + '</div>');
          P.push('<div class="ans">参考答案：<div class="anspts">' + fmtAns(ans) + '</div></div>');
          if (q.kps) P.push('<div class="exp">踩分点：' + fmtAns(q.kps) + '</div>');
          var im = strokesToDataURL(hw[q.id], 900, 230);
          if (im) P.push('<img class="hwimg" src="' + im + '">');
          P.push('</div>');
        });
      }
      selfSec("四、简答题", m.short, "short");
      selfSec("五、论述 / 推导题", m.calc, "calc");
      selfSec("六、名词解释", m.term, "term");
      P.push('</section>');
    });
    return P.join("");
  }

  function printDoc(bodyHtml, title, css) {
    var html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>' + (css || PRINT_CSS) + '</style></head><body>' + bodyHtml + '</body></html>';
    var iframe = document.createElement("iframe");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
    document.body.appendChild(iframe);
    var doc = iframe.contentWindow.document;
    doc.open(); doc.write(html); doc.close();
    setTimeout(function () {
      try { iframe.contentWindow.focus(); iframe.contentWindow.print(); }
      catch (e) { alert("打印失败：" + e.message); }
      setTimeout(function () { iframe.remove(); }, 60000);
    }, 300);
  }

  function exportChapterPDF(cid) {
    var ch = window.CHAPTERS[cid];
    printDoc(buildChapterDoc(cid, ch), ch.title + " 题目与作答");
  }

  function exportAllPDF() {
    var M = window.MANIFEST || [];
    var P = ['<h1>生物化学 · 全部章节（题目与我的作答）</h1>', '<p class="meta">导出时间：' + esc(new Date().toLocaleString("zh-CN")) + '</p>'];
    M.forEach(function (m) { var ch = window.CHAPTERS[m.id]; if (ch) P.push(buildChapterDoc(m.id, ch)); });
    printDoc(P.join(""), "生物化学 全部题目与作答");
  }

  /* ================= 闪卡 PDF 导出（按章） ================= */
  var CARDS_CSS =
    "body{font-family:'Microsoft YaHei','PingFang SC',sans-serif;color:#111;font-size:12px;line-height:1.6;margin:0}" +
    "h1{font-size:20px;color:#1f5c8b;border-bottom:2px solid #1f5c8b;padding-bottom:6px;margin:0 0 6px}" +
    "h2{font-size:15px;color:#7a2a24;border-left:5px solid #c0392b;padding-left:8px;margin:16px 0 8px;page-break-after:avoid}" +
    ".meta{color:#666;font-size:11px;margin:4px 0 12px}" +
    ".fc{padding:5px 10px;margin:5px 0;page-break-inside:avoid;border-bottom:1px dashed #ddd}" +
    ".fcn{color:#1f5c8b;font-weight:700}" +
    ".fcq{font-weight:700;color:#111}" +
    ".fca{color:#0a6b2e;margin-top:2px}" +
    ".fcm{color:#9a6b00;font-size:11px;margin-top:2px}" +
    "@media print{@page{size:A4;margin:14mm}}";

  function buildCardsDoc(cid, ch) {
    var cards = buildCards().filter(function (c) { return c.ch === cid; });
    var byMod = {};
    cards.forEach(function (c) { var k = (c.mod == null ? "z" : c.mod); (byMod[k] = byMod[k] || []).push(c); });
    var P = ['<h1>' + esc(ch.title) + ' · 闪卡</h1>',
      '<p class="meta">共 ' + cards.length + ' 张 · 导出时间：' + esc(new Date().toLocaleString("zh-CN")) + ' · 数据存本机</p>'];
    Object.keys(byMod).sort(function (a, b) { return (a === "z" ? 99 : a) - (b === "z" ? 99 : b); }).forEach(function (mi) {
      var arr = byMod[mi];
      P.push('<h2>' + esc(arr[0].modName || "其他") + "（" + arr.length + "）</h2>");
      arr.forEach(function (c, i) {
        var back = String(c.back || "").replace(/<img[^>]*>/g, "");
        P.push('<div class="fc"><div class="fcq"><span class="fcn">' + (i + 1) + ".</span> " + esc(c.front) +
          '</div><div class="fca">' + back + "</div></div>");
      });
    });
    return P.join("");
  }
  function exportCardsPDF(cid) {
    var ch = window.CHAPTERS[cid]; if (!ch) return;
    printDoc(buildCardsDoc(cid, ch), ch.title + " 闪卡", CARDS_CSS);
  }
  function exportAllCardsPDF() {
    var M = window.MANIFEST || [];
    var P = ['<h1>生物化学 · 全部闪卡</h1>', '<p class="meta">导出时间：' + esc(new Date().toLocaleString("zh-CN")) + '</p>'];
    M.forEach(function (m) { var ch = window.CHAPTERS[m.id]; if (ch) P.push(buildCardsDoc(m.id, ch)); });
    printDoc(P.join(""), "生物化学 全部闪卡", CARDS_CSS);
  }

  /* ================= chapter page ================= */
  /* ---------- 本页自测（选做）与掌握度热力图 ---------- */
  function pickCheckpoint(qByKp, kp) {
    var arr = qByKp[kp]; if (!arr) return null;
    for (var i = 0; i < arr.length; i++) {
      if (arr[i].kind === "mcq" || arr[i].kind === "judge" || arr[i].kind === "fill") return arr[i];
    }
    return null;
  }
  function renderCheckpoint(cid, kp, qByKp, slide) {
    var pick = pickCheckpoint(qByKp, kp);
    var q, kind;
    if (slide && slide.check && slide.check.src === "PPT原文题") { q = slide.check; kind = q.kind || "fill"; }
    else if (pick) { q = pick.q; kind = pick.kind; }
    else if (slide && slide.check) { q = slide.check; kind = slide.check.kind || "mcq"; }
    else return null;
    var box = el("div", "checkpoint");
    box.appendChild(el("div", "cp-h", "🎯 本页自测（选做，不计入已读）" + (slide && slide.check && slide.check.src ? " · " + slide.check.src : "")));
    appendPdfReq(box, q);
    if (q.img) { var cimg = el("img", "cp-img"); cimg.src = q.img; cimg.alt = "题目配图"; cimg.loading = "lazy"; box.appendChild(cimg); }
    if (q.guide) {
      var gd = el("details", "cp-guide");
      gd.open = true;
      gd.innerHTML = "<summary>📖 先学：考点讲解</summary><div class='cp-guidebody'>" + fmtAns(q.guide) + "</div>";
      box.appendChild(gd);
    }
    var done = false;
    var fb = el("div", "cp-fb");
    function optLetter(o) { return String(o).trim().charAt(0); }
    function answerText() {
      if (kind === "mcq") {
        for (var i = 0; i < (q.o || []).length; i++) if (optLetter(q.o[i]) === String(q.a).trim()) return q.o[i];
        return String(q.a);
      }
      return q.a != null ? String(q.a) : "";
    }
    function grade(correct, opts, chosenEl) {
      if (done) return; done = true;
      kpRecord(kp, correct);
      if (!correct) srsRate(q.id, 0); else if (srsGet(q.id)) srsRate(q.id, 2);
      if (opts) {
        Array.prototype.forEach.call(opts.children, function (b) {
          var isRight = (kind === "judge") ? (b.textContent.trim() === String(q.a).trim()) : (optLetter(b.textContent) === String(q.a).trim());
          if (isRight) b.classList.add("right");
        });
        if (chosenEl && !correct) chosenEl.classList.add("wrong");
      }
      var fbhtml = (correct ? '<span class="ok">✔ 正确</span>' : '<span class="no">✘ 错误</span>') +
        '　正确答案：<b>' + esc(answerText()) + "</b>" +
        (q.e ? '<div class="q-exp"><b>解析</b><div class="anspts">' + fmtExp(q.e) + "</div></div>" : "");
      if (q.oe && q.oe.length) {
        fbhtml += '<div class="cp-oe"><b>选项解析</b><ul>' + q.oe.map(function (x, i) {
          return "<li><b>" + String(q.o && q.o[i] ? q.o[i] : "").trim().charAt(0) + "</b>：" + esc(x) + "</li>";
        }).join("") + "</ul></div>";
      }
      fb.innerHTML = fbhtml;
      var rb = el("button", "cp-opt cp-retry", "重做");
      rb.onclick = function () {
        done = false; fb.innerHTML = "";
        if (opts) Array.prototype.forEach.call(opts.children, function (b) { b.classList.remove("right", "wrong"); });
        if (kind === "fill" && box._fillInput) box._fillInput.value = "";
      };
      fb.appendChild(rb);
    }
    if (kind === "short") {
      box.appendChild(el("div", "cp-q", esc(cleanOCR(q.q || "请复述本页核心知识点。"))));
      var inp0 = el("textarea", "cp-in");
      inp0.rows = 4;
      inp0.placeholder = "先自己写答案/公式，也可以点语音输入";
      box.appendChild(inp0); box.appendChild(attachVoice(cid, inp0));
      var showB = el("button", "cp-opt", "显示参考答案");
      showB.onclick = function () {
        fb.innerHTML = '<div class="cp-ans"><b>参考答案</b>：<div class="anspts">' + fmtAns(q.a || "本页为过渡页，无文字要点。") + "</div>" + (q.e ? '<div class="cp-exp"><b>解析</b><div class="exp-lines">'+fmtExp(q.e)+'</div></div>' : '') + '</div>';
        var rb0 = el("button", "cp-opt cp-retry", "重做");
        rb0.onclick = function () { fb.innerHTML = ""; inp0.value = ""; showB.disabled = false; };
        fb.appendChild(rb0);
        showB.disabled = true;
      };
      box.appendChild(showB);
      box.appendChild(fb);
      return box;
    }
    if (kind === "mcq") {
      box.appendChild(el("div", "cp-q", esc(cleanOCR(q.q))));
      var opts = el("div", "cp-opts");
      q.o.forEach(function (o, i) { var b = el("button", "cp-opt", esc(cleanOCR(o))); b.onclick = function () { grade(optLetter(o) === String(q.a).trim(), opts, b); }; opts.appendChild(b); });
      box.appendChild(opts);
    } else if (kind === "judge") {
      box.appendChild(el("div", "cp-q", "判断：下列说法是否正确？ " + esc(cleanOCR(q.q))));
      var o2 = el("div", "cp-opts");
      ["对", "错"].forEach(function (v) { var b = el("button", "cp-opt", v); b.onclick = function () { grade(v === q.a, o2, b); }; o2.appendChild(b); });
      box.appendChild(o2);
    } else {
      box.appendChild(el("div", "cp-q", esc(cleanOCR(q.q))));
      var inp = el("input", "cp-in"); inp.placeholder = "输入答案（可留空，直接看答案）"; box._fillInput = inp; box.appendChild(inp); box.appendChild(attachVoice(cid, inp));
      var bc = el("button", "cp-opt", "检查"); bc.onclick = function () { grade(fuzzyMatch(q.a, inp.value)); };
      var bs = el("button", "cp-opt", "查看答案解析"); bs.onclick = function () {
        fb.innerHTML = '<div class="cp-ans"><b>答案：</b>' + esc(answerText()) + (q.e ? '<div class="cp-exp"><b>解析</b><div class="anspts">' + fmtExp(q.e) + '</div></div>' : '') + '</div>';
      };
      box.appendChild(bc); box.appendChild(bs);
    }
    box.appendChild(fb);
    return box;
  }
  function renderHeatmap(cid, ch, host) {
    var slides = (ch.modules[0] && ch.modules[0].slides) || [];
    var raw = (ch.toc || []).slice();
    var blocks = [], covered = [];
    for (var i = 0; i < slides.length; i++) covered[i] = false;
    function pushBlock(title, start, end) {
      start = Math.max(0, Math.min(slides.length, +start || 0));
      end = Math.max(start, Math.min(slides.length, +end || start));
      if (end <= start) return;
      blocks.push({ title: title, start: start, end: end });
      for (var i = start; i < end; i++) covered[i] = true;
    }
    raw.forEach(function (b, i) { pushBlock(b.title || ("知识块" + (i + 1)), b.start, b.end); });
    if (!blocks.length) pushBlock("全部内容", 0, slides.length);
    var gapStart = -1;
    for (var gi = 0; gi <= slides.length; gi++) {
      var missing = gi < slides.length && !covered[gi];
      if (missing && gapStart < 0) gapStart = gi;
      if (!missing && gapStart >= 0) { pushBlock("未归类内容", gapStart, gi); gapStart = -1; }
    }
    var qRules = {
      bc11: [
        [/RNA|tRNA|mRNA|hnRNA|核糖|转录/, 2],
        [/DNA|Watson|Crick|双螺旋|核小体|超螺旋|变性|Tm|重组技术|中心法则/, 1],
        [/核酸|核苷酸|核苷|碱基|磷酸二酯键|Miescher|Chargaff|化学组成|水解/, 0]
      ],
      bc12: [
        [/限制性内切酶|限制酶/, 1],
        [/紫外|A260|A280|增色|减色/, 2],
        [/碱水解|酸水解|核酸酶|水解/, 0],
        [/变性|复性|Tm|Cot|杂交|Southern|Northern|Western|密度|GC含量/, 3]
      ],
      bc13: [
        [/脂溶性|维生素A|维生素D|维生素E|维生素K|夜盲|佝偻|血凝/, 1],
        [/水溶性|维生素B|维生素C|TPP|NAD|FAD|PLP|THF|生物素|钴胺|坏血|一碳|辅酶/, 2],
        [/维生素|总论|定义|分类/, 0]
      ],
      bc14: [
        [/何谓激素|定义|化学本质|分类|激素的概念|性质和特征/, 0],
        [/受体|cAMP|IP3|DAG|G蛋白|RTK|第二信使|信号转导|级联|作用机制/, 2],
        [/下丘脑|轴|昆虫|调节/, 3],
        [/胰岛素|胰高血糖素|甲状腺|肾上腺素|皮质激素|性激素|生长激素|PTH|降钙素|垂体|激素/, 1]
      ]
    };
    function blockIndexFor(q) {
      var text = String(q.q || q.term || "") + " " + String(q.def || "");
      var rules = qRules[cid] || [];
      for (var ri = 0; ri < rules.length; ri++) if (rules[ri][0].test(text)) return rules[ri][1];
      var qt = String(q.q || q.term || "").replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, "");
      var qg = []; for (var qi = 0; qi < qt.length - 1; qi++) qg.push(qt.substr(qi, 2));
      var best = -1, bestScore = 1;
      blocks.forEach(function (b, bi) {
        if (/AI主讲|精读|过程版|图卡|学习支持|使用评估|卡点|总结|测试|附录|封面|导览|补充|专项|难点|练习|强化|反应式/.test(b.title)) return;
        var bt = String(b.title || "").replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, "");
        var score = 0; for (var j = 0; j < qg.length; j++) if (bt.indexOf(qg[j]) >= 0) score++;
        if (score > bestScore) { bestScore = score; best = bi; }
      });
      if (best >= 0) return best;
      var m = String(q.kpId || "").match(/_s\d+_(\d+)$/);
      var idx = m ? +m[1] : null;
      if (idx != null) for (var bi2 = 0; bi2 < blocks.length; bi2++) if (idx >= blocks[bi2].start && idx < blocks[bi2].end) return bi2;
      return -1;
    }
    function testAnswer(q, kind) {
      var rec, correct = false, answered = false;
      if (kind === "mcq") { rec = mcqStore(cid)[q.id]; answered = !!(rec && rec.last != null); correct = answered && String(rec.last).trim() === String(q.a).trim(); }
      else if (kind === "judge") { rec = judgeStore(cid)[q.id]; answered = !!(rec && rec.last != null); correct = answered && String(rec.last).trim() === String(q.a).trim(); }
      else if (kind === "fill") { rec = fillStore(cid)[q.id]; answered = !!(rec && rec.last != null); correct = answered && fuzzyMatch(q.a, rec.last); }
      else { rec = selfStore(cid)[q.id]; answered = !!(rec && rec.state); correct = answered && rec.state === "ok"; }
      return { answered: answered, correct: correct };
    }
    function testStatsForBlock(bi) {
      var done = 0, ok = 0, total = 0;
      ["mcq", "judge", "fill", "short", "calc", "term"].forEach(function (kind) {
        (ch[kind] || []).forEach(function (q) {
          if (blockIndexFor(q) !== bi) return;
          total++;
          var a = testAnswer(q, kind);
          if (a.answered) done++;
          if (a.correct) ok++;
        });
      });
      return { total: total, done: done, ok: ok, pct: done ? Math.round(ok * 100 / done) : null };
    }
    function webStatsForBlock(bi) {
      var doneMap = {};
      try { doneMap = JSON.parse(localStorage.getItem("ex_done_" + cid) || "{}") || {}; } catch (e) {}
      var total = 0, done = 0;
      (ch.exercises || []).forEach(function (q) {
        if (blockIndexFor(q) !== bi) return;
        total++; if (doneMap[q.id]) done++;
      });
      return { total: total, done: done, pct: total ? Math.round(done * 100 / total) : null };
    }
    var allTestQ = [];
    ["mcq", "judge", "fill", "short", "calc", "term"].forEach(function (kind) { (ch[kind] || []).forEach(function (q) { allTestQ.push(q); }); });
    var chapterTestStats = (function () {
      var done = 0, ok = 0;
      allTestQ.forEach(function (q) { var kind = "short"; ["mcq","judge","fill","short","calc","term"].some(function (k) { if ((ch[k] || []).indexOf(q) >= 0) { kind = k; return true; } return false; }); var a = testAnswer(q, kind); if (a.answered) done++; if (a.correct) ok++; });
      return { total: allTestQ.length, done: done, ok: ok, pct: done ? Math.round(ok * 100 / done) : null };
    })();
    var webAllStats = (function () {
      var doneMap = {}; try { doneMap = JSON.parse(localStorage.getItem("ex_done_" + cid) || "{}") || {}; } catch (e) {}
      var total = (ch.exercises || []).length, done = 0;
      (ch.exercises || []).forEach(function (q) { if (doneMap[q.id]) done++; });
      return { total: total, done: done, pct: total ? Math.round(done * 100 / total) : null };
    })();
    var unbound = allTestQ.filter(function (q) { return blockIndexFor(q) < 0; }).length;
    function blockStats(b, bi) {
      var seen = seenStore(cid), total = b.end - b.start, read = 0, mastered = 0, sum = 0;
      for (var i = b.start; i < b.end; i++) {
        var kp = cid + "_s0_" + i;
        if (seen[kp]) read++;
        var v = kpMastery(kp);
        sum += v; if (v >= 0.6) mastered++;
      }
      var avg = total ? Math.round(sum * 100 / total) : 0;
      var readPct = total ? Math.round(read * 100 / total) : 0;
      var ts = testStatsForBlock(bi);
      var ws = webStatsForBlock(bi);
      var qTotal = ts.total + ws.total, qDone = ts.done + ws.done;
      var qStatus = !qTotal ? "无题" : qDone >= qTotal && (ts.pct == null || ts.pct >= 80) ? "已掌握" : qDone > 0 ? "学习中" : "未开始";
      return { total: total, read: read, mastered: mastered, avg: avg, readPct: readPct, test: ts, web: ws, qTotal: qTotal, qDone: qDone,
        status: qStatus };
    }
    function draw() {
      var total = slides.length, mastered = 0;
      slides.forEach(function (s) { if (kpMastery(cid + "_s0_" + s.i) >= 0.6) mastered++; });
      var html = '<span id="blockprogress"></span><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">' +
        '<h3 style="margin:0">🧭 知识点掌握度</h3><span class="hint">章节测试 已做 ' + chapterTestStats.done + "/" + chapterTestStats.total + ' · 正确率 ' + (chapterTestStats.pct == null ? "—" : chapterTestStats.pct + "%") + ' ｜ 网页题 已掌握 ' + webAllStats.done + "/" + webAllStats.total + ' ｜ 按题统计 ｜ 点方块跳到该页</span></div>' +
        '<div class="hm-legend">' +
        '<span><i class="hm-cell hm-0"></i>未学</span>' +
        '<span><i class="hm-cell hm-c"></i>学过·未掌握</span>' +
        '<span><i class="hm-cell hm-b"></i>已掌握</span>' +
        '<span><i class="hm-cell hm-a"></i>熟练</span>' +
        '<span><i class="hm-cell hm-0 hm-conf"></i>待问/没听懂</span>' +
        '<span class="hint">掌握度 = 0.6×答对率 + 0.4×复习强度；答错或自评“不会”会下降</span>' +
        '</div>';
      blocks.forEach(function (b, bi) {
        var st = blockStats(b, bi);
        var testTxt = st.test.total ? (' · 章节测试 ' + st.test.done + "/" + st.test.total + ' · 正确率 ' + (st.test.pct == null ? "—" : st.test.pct + "%")) : ' · 章节测试 0';
        var webTxt = st.web.total ? (' · 网页题 ' + st.web.done + "/" + st.web.total + '（' + (st.web.pct == null ? "—" : st.web.pct + "%") + '）') : '';
        html += '<div class="hm-mod"><div class="hm-name"><a href="#s_' + cid + '_s0_' + b.start + '">' +
          esc(b.title) + '</a><span class="hm-block-meta"> ' + (b.start + 1) + "–" + b.end + '页' + testTxt + webTxt + ' · ' + st.status + '</span></div><div class="hm-grid">';
        for (var i = b.start; i < b.end; i++) {
          var s = slides[i]; if (!s) continue;
          var kp = cid + "_s0_" + s.i, v = kpMastery(kp);
          var cell = v >= 0.8 ? "hm-a" : v >= 0.6 ? "hm-b" : v > 0 ? "hm-c" : "hm-0";
          if (isConfused(cid, kp)) cell += " hm-conf";
          html += '<a class="hm-cell ' + cell + '" href="#s_' + kp + '" title="' + esc(s.title) + '（掌握度 ' + Math.round(v * 100) + '%）' + (isConfused(cid, kp) ? " · 待问" : "") + '"></a>';
        }
        html += '</div></div>';
      });
      if (unbound) html += '<p class="hint" style="margin-top:6px">另有 ' + unbound + ' 道章节测试题暂未绑定知识块，未计入上方测题统计。</p>';
      host.innerHTML = html;
    }
    draw();
    window.__refreshHeat = draw;
    window.__refreshBlocks = draw;
  }

  function renderExamBlock(cid, s, key) {
    var q = s.exam;
    if (!q) return null;
    var box = el("div", "checkpoint examcheck");
    box.appendChild(el("div", "cp-h", "📝 本页考题（期末/章节考试风格）" + (q.src ? " · " + q.src : "")));
    if (q.kind === "mcq") {
      box.appendChild(el("div", "hint", "选一个选项；答错自动进入错题本，可点“再做一次”。"));
      box.appendChild(renderMCQ(cid, q, 1));
      return box;
    }
    box.appendChild(el("div", "cp-q", esc(cleanOCR(q.q || ""))));
    var ta = el("textarea", "cp-in");
    ta.rows = 4;
    ta.placeholder = "先按考试要求写出答案要点/步骤，再展开参考答案核对";
    box.appendChild(ta);
    var fb = el("div", "cp-fb");
    var b = el("button", "cp-opt", "显示参考答案");
    b.onclick = function () {
      fb.innerHTML = '<div class="cp-ans"><b>参考答案 / 得分点</b><div class="anspts">' + fmtAns(q.a || "") + '</div>' + (q.e ? '<div class="cp-exp"><b>解析</b><div class="exp-lines">'+fmtExp(q.e)+'</div></div>' : '') + '</div>';
      b.disabled = true;
    };
    box.appendChild(b); box.appendChild(fb);
    return box;
  }

  function renderSymbols(symbols) {
    var box = el("div", "symbolbox");
    box.appendChild(el("div", "sym-h", "🔤 符号说明（先看懂符号，再代公式）"));
    var t = el("table", "sym-table");
    var thead = document.createElement("thead");
    var tr = document.createElement("tr");
    ["符号", "代表什么", "单位 / 说明"].forEach(function (h) { var th = document.createElement("th"); th.textContent = h; tr.appendChild(th); });
    thead.appendChild(tr); t.appendChild(thead);
    var tb = document.createElement("tbody");
    symbols.forEach(function (x) {
      var r = document.createElement("tr");
      [x.sym, x.mean, x.unit].forEach(function (v, i) {
        var td = document.createElement("td"); td.textContent = v || ""; if (i === 0) td.className = "sym"; r.appendChild(td);
      });
      tb.appendChild(r);
    });
    t.appendChild(tb); box.appendChild(t);
    return box;
  }

  function renderQuizIntro(items) {
    var box = el("div", "quizset");
    box.appendChild(el("div", "qz-h", "📚 原书课后题（网页互动）"));
    box.appendChild(el("div", "hint", "下面 15 题来自《上册笔记和课后习题详解》第1章；先独立作答，再展开答案。"));
    var ul = document.createElement("ul"); ul.className = "qz-list";
    items.forEach(function (t) { var li = document.createElement("li"); li.textContent = t; ul.appendChild(li); });
    box.appendChild(ul); return box;
  }

  function renderQuizSet(cid, quiz, title) {
    var isBcQuiz = /对应\s*bc/i.test(String(title || ""));
    var body = el("div", isBcQuiz ? "bcquiz-body" : "quizset-inner");
    body.appendChild(el("div", "hint", "选择或填空后立即判分；答错自动进入错题本，可再做一次。"));
    quiz.forEach(function (q, i) {
      if (q.kind === "fill") body.appendChild(renderFill(cid, q, i + 1));
      else if (q.kind === "short") body.appendChild(renderSelf(cid, q, i + 1, "short"));
      else body.appendChild(renderMCQ(cid, q, i + 1));
    });
    if (isBcQuiz) {
      var fold = el("details", "slide-fold bcquiz-fold");
      fold.open = false;
      fold.appendChild(el("summary", "", esc(title || "🧩 对应 bc 题")));
      fold.appendChild(body);
      return fold;
    }
    var box = el("div", "quizset");
    box.appendChild(el("div", "qz-h", title || "🎯 课堂自测（网页互动）"));
    box.appendChild(body);
    return box;
  }

  function renderQuizReview(cid, ch) {
    var box = el("div", "quizset quizreview");
    box.appendChild(el("div", "qz-h", "📕 课堂自测后的复习清单"));
    box.appendChild(el("div", "hint", "先完成上一页 5 道题；错题会自动记录到错题本。"));
    var ul = el("ul", "qz-list");
    ["错题本：查看做错的选择/填空，并重做。",
     "本页自测：逐页短答，检查概念是否讲得出来。",
     "本页选择题：79 道页级选择题，按页训练。",
     "章末测试 / 附录C：15 道原书课后题，适合期末。",
     "复习顺序：错题 → 本页短答 → 课后题 → 章末测试。"].forEach(function (t) {
      var li = document.createElement("li"); li.textContent = t; ul.appendChild(li);
    });
    box.appendChild(ul);
    var b = el("button", "navbtn", "打开错题本");
    b.style.cssText = "width:auto;display:inline-block;margin-top:8px";
    b.onclick = function () { openWrongDrawer(cid, ch); };
    box.appendChild(b);
    return box;
  }

  var BC_TEACHER_CALC_EXTRA = {
    "t-intro": {q:"将5 μL蛋白样品稀释至500 μL后测得浓度0.2 mg/mL，求原样品浓度。",a:"稀释100倍，原浓度=0.2×100=20 mg/mL。",kps:"稀释倍数100；20 mg/mL"},
    "t-aa": {q:"甘氨酸pKa1=2.34、pKa2=9.60，计算其等电点pI。",a:"pI=(2.34+9.60)/2=5.97。",kps:"pI=(pKa1+pKa2)/2=5.97"},
    "t-primary": {q:"某蛋白含2条肽链、共200个氨基酸残基，平均残基质量110，求其Mr。",a:"200×110=22000 Da（约22 kDa）。",kps:"Mr=残基数×平均残基质量=22000 Da"},
    "t-struct1": {q:"某α螺旋长3.0 nm，每残基沿轴上升0.15 nm、每圈3.6残基，求残基数与圈数。",a:"残基数=3.0/0.15=20；圈数=20/3.6≈5.6圈。",kps:"20个残基；约5.6圈"},
    "t-struct2": {q:"某球状蛋白Mr=60000，平均残基质量100，求残基数；若为全α螺旋，按0.15 nm/残基估算总长。",a:"60000/100=600个残基；600×0.15=90 nm。",kps:"600个残基；全α约90 nm"},
    "t-struct_review": {q:"凝胶过滤柱Vt=120 mL、Vo=40 mL、Vi=80 mL，某蛋白Ve=80 mL，求Kav。",a:"Kav=(Ve−Vo)/Vi=(80−40)/80=0.5。",kps:"Kav=0.5，部分进入凝胶孔"},
    "t-protein_props": {q:"某蛋白溶液100 mL含蛋白50 mg，求浓度；取1 mL稀释10倍后浓度多少？",a:"原浓度=50/100=0.5 mg/mL；稀释10倍后=0.05 mg/mL。",kps:"0.5 mg/mL；稀释后0.05 mg/mL"},
    "t-enzyme_intro": {q:"某酶液2 mL含蛋白4 mg、总活力800 U，求比活力。",a:"比活力=800/4=200 U/mg。",kps:"比活力=总活力/总蛋白=200 U/mg"},
    "t-enzyme_kinetics": {q:"某酶Km=5.0×10^-4 mol/L、Vmax=200 μmol·L^-1·min^-1，求[S]=Km时的反应速率v。",a:"[S]=Km时v=Vmax/2=100 μmol·L^-1·min^-1。",kps:"v=Vmax/2=100 μmol·L^-1·min^-1"},
    "t-enzyme_mech": {q:"某酶[E]t=4.0 nmol/L、kcat=50 s^-1，求Vmax（μmol·L^-1·s^-1）。",a:"Vmax=kcat[E]t=50×4.0×10^-9 mol·L^-1·s^-1=0.20 μmol·L^-1·s^-1。",kps:"Vmax=kcat[E]t=0.20 μmol·L^-1·s^-1"},
    "t-enzyme_reg": {q:"某别构酶Hill系数h=2、K0.5=10 μM，按Hill方程求[S]=30 μM时的Y。",a:"Y=30²/(10²+30²)=900/1000=0.90。",kps:"Hill方程；Y=0.90"},
    "t-ribozyme": {q:"LDH由H、M亚基随机组成四聚体，H:M=1:1，求H2M2同工酶比例。",a:"组合数C(4,2)=6，概率=6×(1/2)^4=6/16=37.5%。",kps:"二项组合；H2M2占37.5%"},
    "t-nucleic_intro": {q:"某双链DNA中A占20%，求T、G、C的百分比。",a:"A=T=20%；G+C=60%，故G=C=30%。",kps:"A=T=20%；G=C=30%"},
    "t-nucleic_struct": {q:"某B-DNA含1000 bp，每圈10 bp、螺距3.4 nm，求螺旋圈数和总长。",a:"圈数=1000/10=100圈；总长=100×3.4=340 nm。",kps:"100圈；340 nm"},
    "t-nucleic_props": {q:"某DNA样品GC含量为50%，按Tm=69.3+0.41×GC%估算Tm。",a:"Tm=69.3+0.41×50=89.8℃。",kps:"Tm=89.8℃"},
    "t-nucleic_methods": {q:"PCR起始模板1000拷贝，25个循环、效率100%，理论产物为多少拷贝？",a:"1000×2^25≈3.36×10^10拷贝。",kps:"产物=起始×2^循环数≈3.36×10^10"},
    "t-vitamins": {q:"每日摄入维生素B12 2.4 μg，若吸收率为50%，实际吸收多少ng？",a:"2.4 μg=2400 ng；2400×50%=1200 ng。",kps:"单位换算；吸收量1200 ng"},
    "t-review12": {q:"某双链DNA中G占22%，求A的百分比。",a:"G=C=22%，A+T=56%，A=T=28%。",kps:"G=C=22%；A=T=28%"}
  };
  function ensureTeacherCalc(ch) {
    if (!ch || String(ch.id || "").indexOf("t-") !== 0 || ch.__calcAdded) return; ch.__calcAdded = true;
    var ex = BC_TEACHER_CALC_EXTRA[ch.id]; if (!ex) return;
    ch.calc = ch.calc || [];
    ch.calc.push({ id: "t_calc_extra_" + ch.id, type: "计算题", subtype: "计算", q: ex.q, a: ex.a, kps: ex.kps, kp: null, knowledge: ex.a, src: "老师PPT章节测试补充" });
  }
  var BC_TEACHER_MCQ_OVERRIDE = {
    "t-review12": [
      {id:"t-rev12_ch_mcq_1",q:"组成蛋白质和核酸的基本单位分别是（　）",o:["A. 氨基酸/核苷酸", "B. 核苷酸/氨基酸", "C. 氨基酸/核苷", "D. 核苷/氨基酸"],a:"A",e:"蛋白质基本单位为氨基酸，核酸基本单位为核苷酸。"},
      {id:"t-rev12_ch_mcq_2",q:"关于肽键，正确的是（　）",o:["A. 由两个α-羧基脱去一分子水缩合而成","B. C—N具部分双键，六原子共肽平面","C. 肽键可自由旋转，不具平面刚性结构","D. 由两个α-氨基脱去一分子水缩合而成"],a:"B",e:"肽键C—N具有部分双键性质，与周围6个原子共肽平面。"},
      {id:"t-rev12_ch_mcq_3",q:"维持蛋白质三级结构的主要作用力是（　）",o:["A. 肽键（维持一级结构的主链共价键）","B. 磷酸二酯键（核酸主链的共价键）","C. 疏水作用、氢键、盐键及范德华力","D. 糖苷键（糖与碱基之间的连接键）"],a:"C",e:"三级结构主要由疏水作用、氢键、盐键和范德华力维持。"},
      {id:"t-rev12_ch_mcq_4",q:"关于DNA与RNA的化学组成，正确的是（　）",o:["A. DNA含脱氧核糖和T，RNA含核糖和U", "B. DNA含核糖和T，RNA含脱氧核糖和U", "C. DNA含核糖和U，RNA含脱氧核糖和T", "D. DNA含脱氧核糖和U，RNA含核糖和T"],a:"A",e:"DNA含脱氧核糖和T，RNA含核糖和U。"},
      {id:"t-rev12_ch_mcq_5",q:"B-DNA碱基对之间横向稳定主要靠（　）",o:["A. 氢键", "B. 碱基堆积力", "C. 磷酸二酯键", "D. 离子键"],a:"A",e:"碱基对之间通过氢键配对维持横向稳定。"},
      {id:"t-rev12_ch_mcq_6",q:"DNA复制、转录、翻译的共同点是（　）",o:["A. 核酸链都按5′→3′方向合成", "B. 都需要DNA聚合酶催化链延伸", "C. 都以DNA单链为模板合成", "D. 都以dNTP为原料合成DNA"],a:"A",e:"复制、转录和翻译中核酸链均按5′→3′方向合成。"},
      {id:"t-rev12_ch_mcq_7",q:"真核mRNA 5′帽和3′polyA尾的主要功能是（　）",o:["A. 保护mRNA、促进出核和翻译", "B. 参与前体mRNA剪接并形成SD序列", "C. 构成核糖体催化肽键形成的活性中心", "D. 维持DNA复制起始复合物的组装"],a:"A",e:"帽子和polyA尾保护mRNA、促进出核和翻译。"},
      {id:"t-rev12_ch_mcq_8",q:"tRNA中识别mRNA密码子的部位是（　）",o:["A. 3′-CCA氨基酸臂","B. D环及可变环","C. TψC环及氨基酸臂","D. 反密码子环"],a:"D",e:"tRNA反密码子环识别mRNA密码子。"},
      {id:"t-rev12_ch_mcq_9",q:"关于蛋白质变性，正确的是（　）",o:["A. 高级结构破坏，共价键不断，失活", "B. 高级结构破坏并伴随部分肽键断裂", "C. 一级结构不变，但全部肽键断裂失活", "D. 变性较轻时均可自发复性并恢复活性"],a:"A",e:"变性破坏高级结构，共价键不断裂，生物活性丧失，不一定能复性。"},
      {id:"t-rev12_ch_mcq_10",q:"分离纯化蛋白质和核酸的共同原则是（　）",o:["A. 按电荷、大小、溶解度、亲和力差异分离", "B. 按电荷、大小、黏度、亲和力差异分离", "C. 按电荷、疏水性、旋光性、亲和力差异分离", "D. 按分子量、溶解度、熔点、亲和力差异分离"],a:"A",e:"分离纯化常利用电荷、大小、溶解度和亲和力等差异。"},
      {id:"t-rev12_add_mcq_1",q:"下列实验与结论对应正确的是（　）",o:["A. Avery证明DNA为转化因子，Hershey证明DNA进入", "B. Avery证明蛋白质为转化因子，Hershey证明DNA未进入", "C. Griffith证明DNA为遗传物质，Avery证明蛋白质进入", "D. Avery证明RNA为转化因子，Hershey证明蛋白质进入"],a:"A",e:"Avery证明DNA是转化因子，Hershey-Chase证明DNA进入细菌。"}
    ],
    "t-vitamins": [
      {id:"t-vit_ch_mcq_1",q:"维生素分类的主要依据是（　）",o:["A. 溶解性","B. 分子量","C. 含氮/金属","D. 颜色"],a:"A",e:"维生素按溶解性分为脂溶性和水溶性。"},
      {id:"t-vit_ch_mcq_2",q:"维生素A缺乏的典型表现是（　）",o:["A. 佝偻病","B. 夜盲/干眼","C. 坏血病","D. 脚气病"],a:"B",e:"维生素A缺乏导致夜盲症、干眼症。"},
      {id:"t-vit_ch_mcq_3",q:"维生素D的活性形式是（　）",o:["A. 视黄酸","B. 生育酚","C. 1,25-(OH)2-D3","D. 凝血醌"],a:"C",e:"维生素D活性形式为1,25-(OH)2-D3。"},
      {id:"t-vit_ch_mcq_4",q:"维生素K参与凝血因子合成的方式是（　）",o:["A. 转氨酶辅酶","B. DNA聚合酶辅酶","C. 抗氧化剂","D. γ-羧化Glu→Gla"],a:"D",e:"维生素K是γ-谷氨酰羧化酶辅因子，使Glu转为Gla。"},
      {id:"t-vit_ch_mcq_5",q:"维生素B1的辅酶形式是（　）",o:["A. TPP","B. FMN","C. NAD+","D. PLP"],a:"A",e:"维生素B1的辅酶形式是硫胺素焦磷酸TPP。"},
      {id:"t-vit_ch_mcq_6",q:"维生素B2的辅酶形式是（　）",o:["A. NAD+","B. FMN/FAD","C. TPP","D. CoA"],a:"B",e:"维生素B2的辅酶形式为FMN和FAD。"},
      {id:"t-vit_ch_mcq_7",q:"维生素B3的辅酶形式是（　）",o:["A. TPP","B. FMN","C. NAD+/NADP+","D. THF"],a:"C",e:"烟酸/烟酰胺的辅酶形式为NAD+和NADP+。"},
      {id:"t-vit_ch_mcq_8",q:"维生素B6的活性辅酶是（　）",o:["A. FAD","B. THF","C. CoA","D. PLP/PMP"],a:"D",e:"维生素B6活性辅酶为PLP和PMP。"},
      {id:"t-vit_ch_mcq_9",q:"生物素作为辅酶的作用是（　）",o:["A. CO2羧化","B. 一碳单位","C. 递氢","D. 转氨基"],a:"A",e:"生物素传递/固定CO2，参与羧化反应。"},
      {id:"t-vit_ch_mcq_10",q:"叶酸缺乏会导致（　）",o:["A. 夜盲症","B. 巨红细胞贫血","C. 坏血病","D. 佝偻病"],a:"B",e:"叶酸缺乏影响一碳单位代谢和DNA合成，导致巨红细胞贫血。"},
      {id:"t-vit_add_mcq_1",q:"维生素E的主要生理功能是（　）",o:["A. 凝血γ羧化","B. 钙磷代谢","C. 脂溶抗氧化","D. 构成视紫红质"],a:"C",e:"维生素E是脂溶性抗氧化剂，保护生物膜。"},
      {id:"t-vit_add_mcq_2",q:"泛酸是哪种辅酶的组成成分（　）",o:["A. TPP","B. FAD","C. THF","D. CoA"],a:"D",e:"泛酸是辅酶A(CoA)的组成成分。"},
      {id:"t-vit_add_mcq_3",q:"硫辛酸在丙酮酸脱氢酶复合体中的作用是（　）",o:["A. 酰基/氢载体","B. 一碳单位","C. CO2","D. 转氨基"],a:"A",e:"硫辛酸作为酰基载体和氢载体参与复合体催化。"},
      {id:"t-vit_add_mcq_4",q:"维生素B12缺乏可引起（　）",o:["A. 夜盲/干眼","B. 巨幼贫血/神经损害","C. 佝偻病","D. 坏血病"],a:"B",e:"维生素B12缺乏导致巨幼红细胞贫血和神经系统损害。"}
    ],
    "t-nucleic_methods": [
      {id:"t-nmeth_ch_mcq_1",q:"琼脂糖凝胶电泳分离DNA时，DNA向哪个电极移动（　）",o:["A. 正极","B. 负极","C. 不移动","D. 随机"],a:"A",e:"DNA磷酸骨架带负电，在电场中向正极移动。"},
      {id:"t-nmeth_ch_mcq_2",q:"相同分子量下三种构象DNA迁移速度通常是（　）",o:["A. 开环/线/超","B. 超/线/开环","C. 线/超/开环","D. 三者相同"],a:"B",e:"超螺旋最紧凑迁移最快，线性次之，开环最慢。"},
      {id:"t-nmeth_ch_mcq_3",q:"EcoRI识别序列和切割特点是（　）",o:["A. CTGCAG/3′黏性","B. GGATCC/平末端","C. GAATTC/5′黏性","D. 随机/平末端"],a:"C",e:"EcoRI识别GAATTC，在G/A间切割，产生5′黏性末端。"},
      {id:"t-nmeth_ch_mcq_4",q:"关于黏性末端与平末端，正确的是（　）",o:["A. 平末端有突出","B. 黏性无突出","C. 平末端效率最高","D. 黏性有突出易连接"],a:"D",e:"黏性末端有单链突出，可通过互补配对提高连接效率。"},
      {id:"t-nmeth_ch_mcq_5",q:"质粒克隆载体通常不具备的结构是（　）",o:["A. 端粒酶基因","B. 复制起点","C. 抗性标记","D. 多克隆位点"],a:"A",e:"质粒载体通常含ori、抗性标记和MCS，不含端粒酶基因。"},
      {id:"t-nmeth_ch_mcq_6",q:"基因组文库与cDNA文库的主要区别是（　）",o:["A. 基因组来自mRNA","B. 基因组含全部DNA/cDNA来自mRNA","C. 都只含外显子","D. cDNA含启动子内含子"],a:"B",e:"基因组文库含全部DNA片段；cDNA文库由mRNA逆转录而来。"},
      {id:"t-nmeth_ch_mcq_7",q:"PCR每个循环三步温度顺序是（　）",o:["A. 退火/变性/延伸","B. 延伸/变性/退火","C. 变性/退火/延伸","D. 变性/延伸/退火"],a:"C",e:"PCR循环顺序为变性→退火→延伸。"},
      {id:"t-nmeth_ch_mcq_8",q:"Sanger测序中导致链延伸终止的是（　）",o:["A. dNTP","B. NTP","C. 引物","D. ddNTP"],a:"D",e:"ddNTP缺少3′-OH，掺入后使链延伸终止。"},
      {id:"t-nmeth_ch_mcq_9",q:"Sanger测序凝胶读序的正确方向是（　）",o:["A. 下往上短下5′→3′","B. 上往下短上5′→3′","C. 中间向两端","D. 随机读"],a:"A",e:"短片段迁移快在下方，从下往上读得到5′→3′序列。"},
      {id:"t-nmeth_ch_mcq_10",q:"DNA微阵列的基本原理是（　）",o:["A. 仅测分子量","B. 固定探针杂交荧光","C. 仅限制酶切","D. 仅PCR扩增"],a:"B",e:"基因芯片固定大量探针，与标记样品杂交后检测荧光信号。"},
      {id:"t-nmeth_add_mcq_1",q:"质粒多克隆位点(MCS)的主要作用是（　）",o:["A. 编码抗性蛋白","B. 提供复制起点","C. 提供多个单一酶切位点","D. 编码端粒酶"],a:"C",e:"MCS提供多个单一限制酶切位点，便于插入外源DNA。"},
      {id:"t-nmeth_add_mcq_2",q:"限制酶图谱是指（　）",o:["A. 氨基酸顺序图","B. 糖代谢图","C. 染色体核型图","D. DNA酶切点图谱"],a:"D",e:"限制酶图谱表示DNA上限制酶切点的排列位置。"},
      {id:"t-nmeth_add_mcq_3",q:"PCR决定扩增特异性的关键成分是（　）",o:["A. 引物与模板互补","B. 凝胶浓度","C. 缓冲液颜色","D. EB浓度"],a:"A",e:"引物与模板的特异互补决定PCR扩增的特异性。"}
    ],
    "t-nucleic_props": [
      {id:"t-nprop_ch_mcq_1",q:"核酸紫外最大吸收峰约为（　）",o:["A. 220nm","B. 260nm","C. 280nm","D. 300nm"],a:"B",e:"核酸碱基共轭环在260nm附近有最大紫外吸收。"},
      {id:"t-nprop_ch_mcq_2",q:"纯DNA和纯RNA的A260/A280通常分别是（　）",o:["A. >1.8/约2.0","B. <1.0/1.0","C. 0.5/0.5","D. 3.0/3.0"],a:"A",e:"纯DNA A260/A280通常>1.8，纯RNA约2.0。"},
      {id:"t-nprop_ch_mcq_3",q:"DNA变性时正确变化是（　）",o:["A. A260降/黏升","B. A260不变/黏不变","C. A260升/黏降","D. 共价键断裂"],a:"C",e:"变性时碱基暴露产生增色效应，A260升高；双链解开黏度下降。"},
      {id:"t-nprop_ch_mcq_4",q:"关于Tm，正确的是（　）",o:["A. 完全降解温度","B. 与GC负相关","C. 与离子强度无关","D. 双螺旋失去一半的温度"],a:"D",e:"Tm是DNA双螺旋解链一半时的温度，与GC含量和离子强度正相关。"},
      {id:"t-nprop_ch_mcq_5",q:"双链DNA热变性后缓慢冷却可发生（　）",o:["A. 复性/退火","B. 降解","C. 甲基化","D. 复制"],a:"A",e:"缓慢冷却使互补单链重新配对，发生复性/退火。"},
      {id:"t-nprop_ch_mcq_6",q:"RNA比DNA更易被碱水解的原因是（　）",o:["A. RNA含脱氧核糖","B. RNA核糖2′-OH成环","C. RNA无磷酸","D. RNA为双链"],a:"B",e:"RNA核糖2′-OH可参与形成环核苷酸中间物，易被碱水解。"},
      {id:"t-nprop_ch_mcq_7",q:"地衣酚法和二苯胺法分别鉴定（　）",o:["A. DNA/RNA","B. 蛋白质/核酸","C. RNA/DNA","D. 糖/脂"],a:"C",e:"地衣酚法测RNA，二苯胺法测DNA。"},
      {id:"t-nprop_ch_mcq_8",q:"Southern blot和Northern blot分别检测（　）",o:["A. RNA/DNA","B. 蛋白/DNA","C. 蛋白/RNA","D. DNA/RNA"],a:"D",e:"Southern blot检测DNA，Northern blot检测RNA。"},
      {id:"t-nprop_ch_mcq_9",q:"核酸在生理pH下带负电主要是因为（　）",o:["A. 磷酸基pI约1.5","B. 碱基带负电","C. 核糖OH带负电","D. 核酸为中性"],a:"A",e:"核酸磷酸基酸性强(pI约1.5)，生理pH下解离带负电。"},
      {id:"t-nprop_ch_mcq_10",q:"关于复性Cot值，正确的是（　）",o:["A. Cot1/2越大越快","B. Cot=C0×t且Cot1/2越小越快","C. 与起始浓度无关","D. 只用于蛋白质"],a:"B",e:"Cot=C0×t，Cot1/2越小表示复性越快、序列复杂度越低。"},
      {id:"t-nprop_add_mcq_1",q:"地衣酚法测定RNA生成的颜色是（　）",o:["A. 蓝色","B. 橙红色","C. 绿色","D. 紫色沉淀"],a:"C",e:"核糖与地衣酚在强酸加热下生成绿色化合物。"},
      {id:"t-nprop_add_mcq_2",q:"蛇毒磷酸二酯酶从3′端水解生成（　）",o:["A. 3′-核苷酸","B. 2′-核苷酸","C. 只有核苷","D. 5′-核苷酸"],a:"D",e:"蛇毒磷酸二酯酶从3′端逐个水解，生成5′-核苷酸。"},
      {id:"t-nprop_add_mcq_3",q:"有利于核酸复性的条件是（　）",o:["A. 缓慢冷却/适当盐温","B. 急冷搅拌","C. 强碱加热","D. 尿素高温"],a:"A",e:"缓慢冷却、适当离子强度和适当温度有利于互补链复性。"}
    ],
    "t-nucleic_struct": [
      {id:"t-nstruct_ch_mcq_1",q:"核酸的基本结构单位是（　）",o:["A. 核苷","B. 核苷酸","C. 碱基","D. 磷酸"],a:"B",e:"核苷酸是核酸的基本结构单位。"},
      {id:"t-nstruct_ch_mcq_2",q:"DNA与RNA在化学组成上的主要区别是（　）",o:["A. DNA脱氧核糖T/RNA核糖U","B. DNA核糖U/RNA脱氧核糖T","C. DNA不含A","D. DNA不含磷酸"],a:"A",e:"DNA含脱氧核糖和胸腺嘧啶，RNA含核糖和尿嘧啶。"},
      {id:"t-nstruct_ch_mcq_3",q:"B-DNA双螺旋的几何参数是（　）",o:["A. 直径1nm/12bp","B. 左手/11bp","C. 直径2nm/10bp/3.4nm","D. 直径3nm/8bp"],a:"C",e:"B-DNA直径约2nm，每圈约10bp，螺距约3.4nm。"},
      {id:"t-nstruct_ch_mcq_4",q:"DNA双螺旋中碱基间的氢键配对是（　）",o:["A. A-T三/G-C两","B. A-G/T-C","C. 全部两个","D. A-T两/G-C三"],a:"D",e:"A与T形成两个氢键，G与C形成三个氢键。"},
      {id:"t-nstruct_ch_mcq_5",q:"核小体核心颗粒中DNA缠绕方式和长度约为（　）",o:["A. 左手1.8圈146bp","B. 右手1.8圈146bp","C. 左手1圈200bp","D. 右手2圈300bp"],a:"A",e:"DNA以左手超螺旋缠绕组蛋白八聚体约1.8圈，核心约146bp。"},
      {id:"t-nstruct_ch_mcq_6",q:"tRNA的二级结构是（　）",o:["A. 双螺旋","B. 倒L形","C. 三叶草形","D. β-折叠"],a:"C",e:"tRNA二级结构为三叶草形。"},
      {id:"t-nstruct_ch_mcq_7",q:"tRNA 3′端的序列和功能是（　）",o:["A. 5′-CCA识别密码子","B. 3′-polyA稳定mRNA","C. 5′帽子起始翻译","D. 3′-CCA接受氨基酸"],a:"D",e:"tRNA 3′端为CCA序列，末端腺苷酸接受活化氨基酸。"},
      {id:"t-nstruct_ch_mcq_8",q:"真核成熟mRNA 5′端和3′端修饰分别是（　）",o:["A. 5′-polyA/3′-帽","B. 5′-帽/3′-polyA","C. 均polyA","D. 均帽"],a:"B",e:"真核mRNA 5′端加帽，3′端加polyA尾。"},
      {id:"t-nstruct_ch_mcq_9",q:"DNA超螺旋的拓扑关系是（　）",o:["A. L=T+W","B. L=T−W","C. T=L+W","D. W=L+T"],a:"A",e:"DNA拓扑关系为L=T+W（连环数=扭转数+超螺旋数）。"},
      {id:"t-nstruct_ch_mcq_10",q:"tRNA三级结构呈（　）",o:["A. 三叶草形","B. 双螺旋","C. 线团","D. 倒L形"],a:"D",e:"tRNA三级结构呈倒L形。"},
      {id:"t-nstruct_add_mcq_1",q:"关于A-DNA、B-DNA和Z-DNA，正确的是（　）",o:["A. 均为右手","B. Z最粗10bp","C. A右手粗短/B右手/Z左手","D. B左手锯齿12bp"],a:"C",e:"A-DNA右手粗短，B-DNA右手，Z-DNA左手。"},
      {id:"t-nstruct_add_mcq_2",q:"tRNA中常见的稀有碱基类型是（　）",o:["A. 甲基化/假尿嘧啶","B. A/T/G","C. C/G/A","D. 只有U/T"],a:"A",e:"tRNA含甲基化碱基、假尿嘧啶等稀有碱基。"},
      {id:"t-nstruct_add_mcq_3",q:"环腺苷酸(cAMP)的生成方式是（　）",o:["A. AMP磷酸化","B. ATP环化","C. GTP水解","D. RNA水解"],a:"B",e:"ATP在腺苷酸环化酶催化下环化生成cAMP。"},
      {id:"t-nstruct_add_mcq_4",q:"NAD+和FAD的化学本质都属于（　）",o:["A. 单纯蛋白","B. 多糖","C. 含核苷酸辅酶","D. 脂质"],a:"C",e:"NAD+和FAD都是含核苷酸的辅酶/辅基。"},
      {id:"t-nstruct_add_mcq_5",q:"真核基因组重复序列的主要类型包括（　）",o:["A. 仅编码序列","B. 仅内含子","C. 仅启动子","D. 单一/中等/高度重复"],a:"D",e:"真核基因组重复序列分为单一序列、中等重复序列和高度重复序列。"}
    ],
    "t-nucleic_intro": [
      {id:"t-nint_ch_mcq_1",q:"最早从白细胞核中分离出核素的科学家是（　）",o:["A. Miescher","B. Watson","C. Crick","D. Chargaff"],a:"A",e:"Miescher最早从白细胞核中分离出核素。"},
      {id:"t-nint_ch_mcq_2",q:"真核细胞中DNA主要分布在（　）",o:["A. 细胞质","B. 核染色体","C. 高尔基体","D. 溶酶体"],a:"B",e:"真核DNA主要分布于细胞核染色体。"},
      {id:"t-nint_ch_mcq_3",q:"绝大多数原核生物的染色体DNA是（　）",o:["A. 线型单链","B. 环状单链","C. 环状双链","D. 线型双链"],a:"C",e:"原核生物染色体DNA通常为环状双链。"},
      {id:"t-nint_ch_mcq_4",q:"类病毒与病毒的主要区别是（　）",o:["A. DNA+蛋白","B. 具细胞结构","C. 仅蛋白质","D. 环状ssRNA无外壳"],a:"D",e:"类病毒仅含小分子环状单链RNA，无蛋白外壳。"},
      {id:"t-nint_ch_mcq_5",q:"Avery转化实验证明（　）",o:["A. 蛋白质是遗传物质","B. RNA是遗传物质","C. DNA是转化因子","D. 多糖是遗传物质"],a:"C",e:"Avery等证明DNA是转化因子，即遗传物质。"},
      {id:"t-nint_ch_mcq_6",q:"Hershey-Chase实验中进入细菌的是（　）",o:["A. 35S蛋白质外壳","B. 32P标记DNA","C. 蛋白质和DNA","D. 多糖"],a:"B",e:"32P标记的噬菌体DNA进入细菌，35S蛋白质留在外壳。"},
      {id:"t-nint_ch_mcq_7",q:"关于RNA功能，错误的是（　）",o:["A. mRNA为模板","B. tRNA转运氨基酸","C. rRNA构成核糖体","D. RNA不能催化"],a:"D",e:"RNA既可作遗传物质，也可具催化功能（核酶）。"},
      {id:"t-nint_ch_mcq_8",q:"snRNA的主要功能是（　）",o:["A. 参与前体mRNA剪接","B. 核糖体骨架","C. 转运氨基酸","D. 储存遗传信息"],a:"A",e:"snRNA参与mRNA前体剪接。"},
      {id:"t-nint_ch_mcq_9",q:"基因的分子定义是（　）",o:["A. 任意DNA片段","B. DNA上有特定功能片段","C. 具催化功能蛋白质","D. RNA聚合酶"],a:"B",e:"基因是DNA上一段具有特定功能的片段。"},
      {id:"t-nint_ch_mcq_10",q:"下列属于中心法则信息流的是（　）",o:["A. 蛋白质→DNA","B. 蛋白质→RNA","C. DNA复制/转录/翻译","D. 多糖→DNA"],a:"C",e:"中心法则包括DNA复制、转录和翻译。"},
      {id:"t-nint_add_mcq_1",q:"参与前体mRNA剪接的RNA是（　）",o:["A. rRNA","B. tRNA","C. vRNA","D. snRNA"],a:"D",e:"snRNA参与前体mRNA剪接。"},
      {id:"t-nint_add_mcq_2",q:"关于类病毒，正确的是（　）",o:["A. 环状ssRNA无外壳","B. DNA+蛋白外壳","C. 原核细胞","D. 仅蛋白质"],a:"A",e:"类病毒仅含小分子环状单链RNA，无蛋白外壳。"}
    ],
    "t-ribozyme": [
      {id:"t-ribo_ch_mcq_1",q:"核酶的化学本质是（　）",o:["A. 蛋白质","B. RNA","C. DNA","D. 多糖"],a:"B",e:"核酶是具催化功能的RNA。"},
      {id:"t-ribo_ch_mcq_2",q:"四膜虫rRNA前体的自我剪接属于（　）",o:["A. 顺式核酶","B. 反式蛋白酶","C. 限制酶切割","D. 逆转录"],a:"A",e:"四膜虫rRNA前体自我剪接属于顺式作用的核酶。"},
      {id:"t-ribo_ch_mcq_3",q:"L19 IVS RNA的重要意义是（　）",o:["A. 证明DNA为遗传物质","B. 所有酶都是蛋白","C. RNA可反式催化反复用","D. 证明PCR扩增"],a:"C",e:"L19 IVS证明RNA可反式催化并可反复使用，是真正的生物催化剂。"},
      {id:"t-ribo_ch_mcq_4",q:"RNase P的催化活性主要来自（　）",o:["A. 蛋白质","B. DNA","C. 脂质","D. RNA"],a:"D",e:"RNase P的催化活性来自其RNA组分。"},
      {id:"t-ribo_ch_mcq_5",q:"同工酶是指（　）",o:["A. 同反应不同结构","B. 同结构不同功能","C. 同酶不同pH","D. 只含单链"],a:"A",e:"同工酶是催化同一反应但分子结构/性质不同的酶。"},
      {id:"t-ribo_ch_mcq_6",q:"LDH由H、M两种亚基组成，理论上同工酶有（　）",o:["A. 2种","B. 5种","C. 3种","D. 8种"],a:"B",e:"四聚体由H/M组合形成H4、H3M、H2M2、HM3、M4共5种同工酶。"},
      {id:"t-ribo_ch_mcq_7",q:"抗体酶的本质是（　）",o:["A. 天然蛋白酶","B. 核酶","C. 催化抗体","D. 多糖"],a:"C",e:"抗体酶是具有催化活性的免疫球蛋白。"},
      {id:"t-ribo_ch_mcq_8",q:"制造抗体酶常用的半抗原设计思路是（　）",o:["A. 底物基态类似物","B. 产物类似物","C. 任意小分子","D. 过渡态类似物"],a:"D",e:"用过渡态类似物作半抗原，诱导产生能稳定过渡态的催化抗体。"},
      {id:"t-ribo_ch_mcq_9",q:"诱导酶是指（　）",o:["A. 诱导物后合成增加","B. 始终高表达的酶","C. 被降解的酶","D. 单链酶"],a:"A",e:"诱导酶在加入诱导物后合成增加。"},
      {id:"t-ribo_ch_mcq_10",q:"生物酶工程改造酶的主要手段是（　）",o:["A. 仅盐析","B. 基因克隆/突变/进化","C. 仅透析","D. 仅电泳"],a:"B",e:"生物酶工程主要通过基因克隆、定点突变和定向进化改造酶。"},
      {id:"t-ribo_add_mcq_1",q:"pH8.6电泳分离LDH同工酶时迁移最快的是（　）",o:["A. LDH5","B. LDH4","C. LDH1","D. LDH2"],a:"C",e:"碱性条件下LDH1(H4)净负电荷最多，迁移最快。"},
      {id:"t-ribo_add_mcq_2",q:"下列不属于酶工程手段的是（　）",o:["A. 基因克隆","B. 定点突变","C. 定向进化","D. 仅盐析"],a:"D",e:"盐析属于分离纯化，不属于酶工程改造手段。"}
    ],
    "t-enzyme_reg": [
      {id:"t-ereg_ch_mcq_1",q:"酶活性调节中最快最直接的方式通常是（　）",o:["A. 别构/共价修饰","B. 诱导合成","C. 酶降解","D. 基因突变"],a:"A",e:"别构调节和共价修饰反应快速、直接，是酶活性短期调节的主要方式。"},
      {id:"t-ereg_ch_mcq_2",q:"别构酶的同促效应物通常是（　）",o:["A. 底物本身","B. 终产物","C. 共价修饰基团","D. 金属离子"],a:"A",e:"同促效应物通常就是底物本身，结合后改变酶构象与亲和力。"},
      {id:"t-ereg_ch_mcq_3",q:"关于反馈抑制，正确的是（　）",o:["A. 终产物激活全部酶","B. 仅发生在分解途径","C. 终产物抑制上游限速酶","D. 永久共价失活"],a:"C",e:"反馈抑制是终产物抑制途径上游限速酶，避免产物过量积累。"},
      {id:"t-ereg_ch_mcq_4",q:"正协同别构酶的v-[S]曲线呈（　）",o:["A. 双曲线","B. 直线","C. 倒S形","D. S形"],a:"D",e:"正协同别构酶具有S形动力学曲线。"},
      {id:"t-ereg_ch_mcq_5",q:"K型效应物主要改变别构酶的（　）",o:["A. Vmax","B. 底物亲和力","C. 相对分子质量","D. 等电点pI"],a:"B",e:"K型效应物改变酶对底物的亲和力(K0.5/Km)，不改变Vmax。"},
      {id:"t-ereg_ch_mcq_6",q:"MWC（齐变）模型的特点是（　）",o:["A. 各亚基逐个序变","B. 整体协同转变难解释负协同","C. 只适用于单体酶","D. 不涉及构象变化"],a:"B",e:"MWC模型认为亚基整体在T/R间协同转变，难以解释负协同效应。"},
      {id:"t-ereg_ch_mcq_7",q:"ATCase受CTP和ATP调节的方式是（　）",o:["A. CTP激活/ATP抑制","B. 两者都激活","C. CTP抑制/ATP激活","D. 两者都抑制"],a:"C",e:"CTP反馈抑制ATCase，ATP激活ATCase。"},
      {id:"t-ereg_ch_mcq_8",q:"GAPDH负协同效应表现为（　）",o:["A. 后续位点更易结合","B. 各位点完全独立","C. 只能结合1个","D. 结合2个后3/4更难"],a:"D",e:"负协同效应表现为结合部分配体后，其余位点结合难度增加。"},
      {id:"t-ereg_ch_mcq_9",q:"糖原磷酸化酶b→a的磷酸化修饰发生在（　）",o:["A. Ser残基","B. Tyr残基","C. Arg残基","D. Trp残基"],a:"A",e:"糖原磷酸化酶通过Ser残基可逆磷酸化实现b型与a型转变。"},
      {id:"t-ereg_ch_mcq_10",q:"酶原激活的本质是（　）",o:["A. 完全降解成氨基酸","B. 有限水解切除抑制肽","C. 别构可逆改变","D. 可逆磷酸化"],a:"B",e:"酶原激活通过有限水解切除抑制肽段，暴露活性中心。"},
      {id:"t-ereg_add_mcq_1",q:"KNF（序变）模型的特点是（　）",o:["A. 所有亚基同时转变","B. 只适用于单体酶","C. 逐个构象变化可解释负协同","D. 不涉及配体结合"],a:"C",e:"KNF序变模型允许亚基逐个发生构象变化，可解释负协同效应。"},
      {id:"t-ereg_add_mcq_2",q:"肾上腺素促糖原分解级联中首先被激活的膜相关酶是（　）",o:["A. 糖原磷酸化酶","B. 磷酸化酶激酶","C. 糖原合酶","D. 腺苷酸环化酶"],a:"D",e:"肾上腺素经受体激活腺苷酸环化酶，产生cAMP并启动级联放大。"}
    ],
    "t-enzyme_mech": [
      {id:"t-mech_ch_mcq_1",q:"酶活性中心是指（　）",o:["A. 所有氨基酸残基","B. 结合催化特定区","C. 仅辅基结合区","D. 电荷最多区域"],a:"B",e:"活性中心是酶分子中结合并催化底物的特定区域。"},
      {id:"t-mech_ch_mcq_2",q:"关于诱导契合学说，正确的是（　）",o:["A. 底物诱导构象改变","B. 活性中心刚性锁","C. 改变平衡常数","D. 形成不可逆复合物"],a:"A",e:"底物诱导酶构象改变，使催化基团正确就位。"},
      {id:"t-mech_ch_mcq_3",q:"酶高效催化的主要原因是（　）",o:["A. 提高反应物能量","B. 改变化学平衡","C. 降低活化能稳过渡态","D. 增加自由能"],a:"C",e:"酶通过降低活化能、稳定过渡态显著加快反应，不改变平衡。"},
      {id:"t-mech_ch_mcq_4",q:"丝氨酸蛋白酶催化三联体通常是（　）",o:["A. Cys-His-Asp","B. Ser-Lys-Glu","C. Thr-His-Glu","D. Ser-His-Asp"],a:"D",e:"丝氨酸蛋白酶催化三联体为Ser-His-Asp。"},
      {id:"t-mech_ch_mcq_5",q:"溶菌酶中活化水分子进攻糖环正电中心的是（　）",o:["A. Glu35广义碱","B. Asp52广义酸","C. His57","D. Ser195"],a:"A",e:"Glu35作为广义碱活化水分子，进攻糖环正电中心。"},
      {id:"t-mech_ch_mcq_6",q:"羧肽酶A催化肽键水解需要哪种金属离子（　）",o:["A. Mg2+","B. Zn2+","C. Fe2+","D. Cu2+"],a:"B",e:"羧肽酶A为含Zn2+的金属酶。"},
      {id:"t-mech_ch_mcq_7",q:"邻近与定向效应是指（　）",o:["A. 酶使底物变性","B. 改变反应平衡","C. 基团靠近定向促碰撞","D. 仅提高底物浓度"],a:"C",e:"酶使反应基团靠近并定向，提高有效碰撞频率。"},
      {id:"t-mech_ch_mcq_8",q:"下列属于共价催化的是（　）",o:["A. 仅提供质子","B. 仅疏水作用","C. 仅金属离子","D. 酰基酶中间物"],a:"D",e:"共价催化中底物与酶形成暂态共价中间物，如酰基-酶。"},
      {id:"t-mech_ch_mcq_9",q:"His咪唑基常作为广义酸碱是因为（　）",o:["A. pKa6近生理可逆","B. 永久带正电","C. 疏水膜内","D. 含巯基"],a:"A",e:"His咪唑基pKa约6，接近生理pH，可逆地质子化/去质子化。"},
      {id:"t-mech_ch_mcq_10",q:"研究酶活性中心必需基团常用（　）",o:["A. 仅测分子量","B. 定点突变/修饰/结构","C. 仅测pI","D. 仅盐析"],a:"B",e:"常用定点突变、化学修饰、亲和标记和结构分析研究活性中心必需基团。"},
      {id:"t-mech_add_mcq_1",q:"RNase A中参与广义酸碱催化的两个His是（　）",o:["A. His57/Asp102","B. His40/His95","C. His12/His119","D. Ser195/His57"],a:"C",e:"RNase A活性中心的His12和His119参与广义酸碱催化。"},
      {id:"t-mech_add_mcq_2",q:"碳酸酐酶催化CO2水合需要哪种金属离子（　）",o:["A. Mg2+","B. Fe2+","C. Cu2+","D. Zn2+"],a:"D",e:"碳酸酐酶是含Zn2+的金属酶。"},
      {id:"t-mech_add_mcq_3",q:"酶活性中心疏水微环境的作用是（　）",o:["A. 提局部浓度/改pKa/排水","B. 降低底物结合","C. 使酶变性","D. 阻止质子转移"],a:"A",e:"疏水微环境提高局部底物浓度、改变pKa并排除水，有利于催化。"}
    ],
    "t-enzyme_kinetics": [
      {id:"t-ekin_ch_mcq_1",q:"米氏方程中Km是指（　）",o:["A. 达Vmax的底物浓度","B. v=Vmax/2的底物浓度","C. 饱和时酶浓度","D. 抑制剂浓度"],a:"B",e:"Km是反应速率达到Vmax一半时的底物浓度。"},
      {id:"t-ekin_ch_mcq_2",q:"[S]≫Km时酶促反应速率接近（　）",o:["A. Km","B. 0","C. Vmax零级","D. kcat/Km"],a:"C",e:"底物远过量时酶被饱和，反应速率接近Vmax，表现为零级反应。"},
      {id:"t-ekin_ch_mcq_3",q:"竞争性抑制的特点是（　）",o:["A. Km增/Vmax不变","B. Km不变/Vmax降","C. 均降低","D. 均升高"],a:"A",e:"竞争性抑制剂使Km增大、Vmax不变，增加底物可解除。"},
      {id:"t-ekin_ch_mcq_4",q:"非竞争性抑制的特点是（　）",o:["A. Km增/Vmax不变","B. Km降/Vmax降","C. 均不变","D. Km不变/Vmax降"],a:"D",e:"非竞争性抑制Km不变、Vmax降低。"},
      {id:"t-ekin_ch_mcq_5",q:"反竞争性抑制的特点是（　）",o:["A. Km增/Vmax不变","B. Km降/Vmax降","C. 均不变","D. Km降/Vmax不变"],a:"B",e:"反竞争性抑制使Km和Vmax均降低。"},
      {id:"t-ekin_ch_mcq_6",q:"Lineweaver-Burk图横、纵截距分别是（　）",o:["A. 1/Km、1/Vmax","B. -Km、Vmax","C. -1/Km、1/Vmax","D. Km、Vmax"],a:"C",e:"双倒数图横截距为-1/Km，纵截距为1/Vmax。"},
      {id:"t-ekin_ch_mcq_7",q:"有机磷农药DIPF抑制乙酰胆碱酯酶属于（　）",o:["A. 竞争可逆","B. 活性中心外可逆","C. 只结合ES可逆","D. 共价不可逆"],a:"D",e:"DIPF与活性中心Ser共价结合，属于不可逆抑制。"},
      {id:"t-ekin_ch_mcq_8",q:"青霉素抑制细菌转肽酶的方式是（　）",o:["A. 底物类似物不可逆失活","B. 竞争可逆","C. 只结合ES可逆","D. 变性剂"],a:"A",e:"青霉素作为底物类似物与转肽酶共价结合，使酶不可逆失活。"},
      {id:"t-ekin_ch_mcq_9",q:"关于pH对酶活性的影响，正确的是（　）",o:["A. 越高活性越高","B. 只影响底物","C. 各有最适pH影响解离","D. 所有酶pH7"],a:"C",e:"每种酶有最适pH，pH影响酶和底物的解离状态。"},
      {id:"t-ekin_ch_mcq_10",q:"磺胺药抗菌的机制是（　）",o:["A. 抑制转肽酶","B. 竞争二氢蝶酸合成酶","C. 抑制旋转酶","D. 不可逆蛋白酶"],a:"B",e:"磺胺与PABA结构类似，竞争抑制二氢蝶酸合成酶。"},
      {id:"t-ekin_add_mcq_1",q:"温度升高时酶促反应速率通常（　）",o:["A. 先升后降变性","B. 一直升高","C. 一直下降","D. 与温度无关"],a:"A",e:"温度升高先加快反应，超过最适温度后酶变性，速率下降。"},
      {id:"t-ekin_add_mcq_2",q:"Eadie-Hofstee图斜率是（　）",o:["A. Km/Vmax","B. 1/Vmax","C. Vmax","D. -Km"],a:"D",e:"Eadie-Hofstee以v对v/[S]作图，斜率为-Km。"},
      {id:"t-ekin_add_mcq_3",q:"关于多底物酶反应，正确的是（　）",o:["A. 都简单米氏","B. 无协同效应","C. 有序/随机/乒乓","D. 不需辅因子"],a:"C",e:"多底物反应可表现为有序顺序、随机顺序或乒乓机制。"}
    ],
    "t-enzyme_intro": [
      {id:"t-eintro_ch_mcq_1",q:"酶与一般化学催化剂的共同点是（　）",o:["A. 降低活化能不改变平衡","B. 改变化学平衡","C. 本质都是蛋白","D. 需高温高压"],a:"A",e:"催化剂降低反应活化能，不改变化学平衡常数。"},
      {id:"t-eintro_ch_mcq_2",q:"全酶由（　）组成",o:["A. 仅酶蛋白","B. 酶蛋白+辅助因子","C. 仅辅酶","D. 核酸+蛋白"],a:"B",e:"全酶=酶蛋白(脱辅酶)+辅助因子。"},
      {id:"t-eintro_ch_mcq_3",q:"与酶蛋白结合紧密、不易透析除去的是（　）",o:["A. 辅酶","B. 底物","C. 辅基","D. 诱导剂"],a:"C",e:"辅基与酶蛋白结合紧密，不易通过透析除去；辅酶结合较松。"},
      {id:"t-eintro_ch_mcq_4",q:"催化A—B+H2O→A—OH+B—H的酶属于（　）",o:["A. 氧化还原酶","B. 裂合酶","C. 异构酶","D. 水解酶"],a:"D",e:"该反应为加水分解化学键，属于水解酶类。"},
      {id:"t-eintro_ch_mcq_5",q:"酶的专一性是指（　）",o:["A. 特定反应或底物","B. 都催化同一反应","C. 只催化放能反应","D. 只在体外有活性"],a:"A",e:"酶对底物和反应类型具有高度专一性。"},
      {id:"t-eintro_ch_mcq_6",q:"解释酶与底物结合时构象改变的学说是（　）",o:["A. 锁钥学说","B. 诱导契合学说","C. 三点附着学说","D. 化学渗透学说"],a:"B",e:"诱导契合学说认为底物诱导酶活性中心构象改变而契合。"},
      {id:"t-eintro_ch_mcq_7",q:"酶活力单位U的定义是（　）",o:["A. 每mg酶蛋白活力","B. 每分子活性中心数","C. 每分钟1μmol底物","D. 每升20min底物量"],a:"C",e:"1 U为规定条件下每分钟催化1 μmol底物转化的酶量。"},
      {id:"t-eintro_ch_mcq_8",q:"酶的比活力是指（　）",o:["A. 每mL总蛋白量","B. 酶相对分子质量","C. 活性中心数","D. 每mg蛋白酶活力"],a:"D",e:"比活力=酶活力单位/酶蛋白质量（U/mg）。"},
      {id:"t-eintro_ch_mcq_9",q:"转换数kcat是指（　）",o:["A. 每活性中心单位时间转化底物数","B. 每mg酶活力单位","C. 每升底物摩尔浓度","D. 抑制剂解离常数"],a:"A",e:"kcat表示每个酶活性中心单位时间转化底物的分子数。"},
      {id:"t-eintro_ch_mcq_10",q:"多酶复合体是指（　）",o:["A. 一种酶多条肽链","B. 多酶非共价连续催化","C. 酶-底物复合物","D. 酶-抑制剂复合物"],a:"B",e:"多酶复合体由多种酶非共价结合，连续催化一系列反应。"},
      {id:"t-eintro_add_mcq_1",q:"催化基团转移的酶属于（　）",o:["A. EC1氧化还原","B. EC3水解","C. EC2转移","D. EC4裂合"],a:"C",e:"转移酶类为EC2，催化甲基、氨基等基团转移。"},
      {id:"t-eintro_add_mcq_2",q:"下列属于多酶复合体的是（　）",o:["A. 溶菌酶","B. 血红蛋白","C. 肌红蛋白","D. 丙酮酸脱氢酶复合体"],a:"D",e:"丙酮酸脱氢酶复合体由多酶组成，催化连续反应。"},
      {id:"t-eintro_add_mcq_3",q:"关于辅酶与辅基，正确的是（　）",o:["A. 辅酶松可透析/辅基紧不易","B. 辅酶一定蛋白","C. 辅基不参与催化","D. 两者形成肽键"],a:"A",e:"辅酶结合松弛可透析除去，辅基结合紧密不易透析。"}
    ],
    "t-protein_props": [
      {id:"t-pprop_ch_mcq_1",q:"蛋白质等电点pI是指（　）",o:["A. 正电最多pH","B. 变性温度","C. 280nm吸收峰","D. 净零溶解度最低"],a:"D",e:"pI是蛋白质净电荷为零时的pH，此时溶解度通常最低。"},
      {id:"t-pprop_ch_mcq_2",q:"盐析沉淀蛋白质的主要机制是（　）",o:["A. 破坏肽键","B. 高盐夺水/中和电荷","C. 变性不可逆","D. 形成共价键"],a:"B",e:"高浓度中性盐夺去水化层并中和电荷，使蛋白聚集沉淀，不失活。"},
      {id:"t-pprop_ch_mcq_3",q:"透析和超滤的主要区别是（　）",o:["A. 完全相同","B. 都靠压力","C. 透析扩散/超滤压力","D. 超滤按电荷"],a:"C",e:"透析靠浓度差扩散，超滤靠压力驱动通过超滤膜。"},
      {id:"t-pprop_ch_mcq_4",q:"SDS-PAGE中决定迁移率的主要因素是（　）",o:["A. 亚基分子量Mr","B. 等电点pI","C. 原电荷和形状","D. 颜色和吸收峰"],a:"A",e:"SDS使蛋白质带均匀负电并变性，迁移率主要取决于亚基分子量。"},
      {id:"t-pprop_ch_mcq_5",q:"等电聚焦电泳分离蛋白质的依据是（　）",o:["A. 分子大小","B. 疏水性","C. 二硫键数目","D. pI差异"],a:"D",e:"IEF在pH梯度中按蛋白质等电点pI差异分离。"},
      {id:"t-pprop_ch_mcq_6",q:"双向电泳第一维和第二维分别是（　）",o:["A. SDS-PAGE/IEF","B. IEF/SDS-PAGE","C. 凝胶过滤/离子交换","D. 亲和层析/电泳"],a:"B",e:"2DE第一维按pI进行IEF，第二维按Mr进行SDS-PAGE。"},
      {id:"t-pprop_ch_mcq_7",q:"阳离子交换层析通常结合（　）",o:["A. 带负电蛋白","B. 中性蛋白","C. 带正电蛋白","D. 所有蛋白都不结合"],a:"C",e:"阳离子交换树脂带负电，结合带正电的蛋白质。"},
      {id:"t-pprop_ch_mcq_8",q:"Ni-NTA亲和层析常用于纯化（　）",o:["A. His6标签蛋白","B. GST标签蛋白","C. 所有核酸","D. 所有膜蛋白"],a:"A",e:"Ni-NTA通过Ni与His标签结合纯化His6标签重组蛋白。"},
      {id:"t-pprop_ch_mcq_9",q:"Western blot检测的是（　）",o:["A. DNA","B. RNA","C. 多糖","D. 蛋白抗原抗体"],a:"D",e:"Western blot通过抗原-抗体反应检测特定蛋白质。"},
      {id:"t-pprop_ch_mcq_10",q:"Bradford法蛋白定量比色波长约为（　）",o:["A. 260nm","B. 595nm","C. 280nm","D. 340nm"],a:"B",e:"考马斯亮蓝G-250与蛋白结合后最大吸收约595nm。"},
      {id:"t-pprop_add_mcq_1",q:"丙酮沉淀蛋白质的正确操作条件是（　）",o:["A. 高温长时间","B. 强碱变性","C. 低温立即分离","D. 常温长时间"],a:"C",e:"丙酮沉淀应在0–4℃、控制用量并立即分离，减少变性。"},
      {id:"t-pprop_add_mcq_2",q:"重金属盐沉淀蛋白质的机制是（　）",o:["A. 与负电蛋白成盐","B. 只形成氢键","C. 降低分子量","D. 破坏肽键"],a:"A",e:"Pb2+、Hg2+、Ag+等与带负电蛋白质结合成不溶性盐而沉淀。"},
      {id:"t-pprop_add_mcq_3",q:"超滤浓缩蛋白质起截留作用的是（　）",o:["A. 凝胶珠","B. 电场","C. 盐析剂","D. 超滤膜"],a:"D",e:"超滤膜具有一定截留分子量，可截留大分子蛋白质。"}
    ],
    "t-struct_review": [
      {id:"t-srev_ch_mcq_1",q:"关于血红蛋白T态与R态，正确的是（　）",o:["A. T盐桥多低/R高","B. T高R低","C. 两态相同","D. O2稳T态"],a:"A",e:"T态盐桥多、对O2亲和力低；R态亲和力高。"},
      {id:"t-srev_ch_mcq_2",q:"Hb氧合曲线呈S形说明（　）",o:["A. 无协同效应","B. 正协同效应","C. 负协同效应","D. 蛋白变性"],a:"B",e:"S形氧合曲线说明Hb亚基间存在正协同效应。"},
      {id:"t-srev_ch_mcq_3",q:"Bohr效应是指（　）",o:["A. 曲线左移","B. 无影响","C. H+/CO2促释氧右移","D. 抑制Hb合成"],a:"C",e:"H+和CO2升高促进Hb释放O2，氧合曲线右移。"},
      {id:"t-srev_ch_mcq_4",q:"BPG对血红蛋白的作用是（　）",o:["A. 结合Fe促氧","B. 曲线左移","C. 解离为单体","D. 结合β稳T右移"],a:"D",e:"BPG结合β链稳定T态，降低O2亲和力，使曲线右移。"},
      {id:"t-srev_ch_mcq_5",q:"镰刀型细胞贫血症的分子基础是（　）",o:["A. β6 Glu→Val","B. α6 Val→Glu","C. Hb完全缺失","D. 血红素过多"],a:"A",e:"HbS为β链第6位Glu→Val，脱氧时聚合导致红细胞镰变。"},
      {id:"t-srev_ch_mcq_6",q:"CO中毒时，正确的是（　）",o:["A. 只抑制呼吸中枢","B. 亲和力约250倍","C. 曲线右移","D. 动脉pO2显著降低"],a:"B",e:"CO与Hb亲和力约为O2的250倍，形成HbCO；氧合曲线左移，动脉pO2可正常。"},
      {id:"t-srev_ch_mcq_7",q:"凝胶过滤最先洗脱的是（　）",o:["A. 分子量最小","B. 正电最多","C. 分子量最大","D. 疏水最强"],a:"C",e:"凝胶过滤中分子量最大的分子不能进入凝胶孔，最先洗脱。"},
      {id:"t-srev_ch_mcq_8",q:"SDS-PAGE测分子量的原理是（　）",o:["A. SDS只变色","B. 蛋白带正电","C. 保持天然构象","D. 统一负电按Mr"],a:"D",e:"SDS使蛋白质变性并带均匀负电，迁移率主要取决于分子量Mr。"},
      {id:"t-srev_ch_mcq_9",q:"Ni-NTA纯化His标签蛋白常用洗脱剂是（　）",o:["A. 咪唑","B. 谷胱甘肽","C. 麦芽糖","D. ATP"],a:"A",e:"咪唑与His标签竞争结合Ni，用于洗脱His标签蛋白。"},
      {id:"t-srev_ch_mcq_10",q:"亲和层析分离蛋白质的依据是（　）",o:["A. 仅分子量","B. 特异可逆亲和","C. 仅等电点","D. 仅溶解度"],a:"B",e:"亲和层析利用配基与目标蛋白的特异可逆亲和力进行分离。"},
      {id:"t-srev_add_mcq_1",q:"双向电泳第一维和第二维分别依据（　）",o:["A. Mr/pI","B. 仅电荷/溶解度","C. pI/Mr","D. 疏水/亲和"],a:"C",e:"2DE第一维按等电点pI聚焦，第二维按亚基分子量Mr分离。"},
      {id:"t-srev_add_mcq_2",q:"Western blot中起特异识别作用的是（　）",o:["A. 凝胶孔径","B. SDS变性","C. 膜吸附","D. 一抗特异结合"],a:"D",e:"Western blot通过一抗与目标蛋白抗原表位特异结合进行识别。"}
    ],
    "t-struct2": [
      {id:"t-s2_ch_mcq_1",q:"超二级结构是指（　）",o:["A. 二级结构组合基序","B. 整条肽链折叠","C. 多亚基组装","D. 氨基酸排列顺序"],a:"A",e:"超二级结构是相邻二级结构组合成的规则基序。"},
      {id:"t-s2_ch_mcq_2",q:"结构域(domain)是指（　）",o:["A. 两个氨基酸残基","B. 独立折叠功能区","C. 一种二级结构","D. 组蛋白八聚体"],a:"B",e:"结构域是肽链中可独立折叠并具有独立功能的区域。"},
      {id:"t-s2_ch_mcq_3",q:"全α型球状蛋白的典型例子是（　）",o:["A. 丝心蛋白","B. 胶原","C. 肌红蛋白","D. 角蛋白"],a:"C",e:"肌红蛋白为全α型球状蛋白；丝心蛋白为β型，胶原为三股螺旋。"},
      {id:"t-s2_ch_mcq_4",q:"球状蛋白三级结构的共同特征是（　）",o:["A. 侧链全暴露","B. 只含α螺旋","C. 无内部空穴","D. 疏水内亲水外"],a:"D",e:"球状蛋白通常疏水侧链埋入内部，亲水基团分布在表面。"},
      {id:"t-s2_ch_mcq_5",q:"肌红蛋白血红素口袋中近端His(F8)的作用是（　）",o:["A. 配位Fe连接蛋白","B. 结合O2氧化Fe","C. 形成二硫键","D. 组成β折叠"],a:"A",e:"近端His(F8)直接配位血红素Fe，将血红素连接在蛋白上。"},
      {id:"t-s2_ch_mcq_6",q:"Anfinsen的RNase A复性实验说明（　）",o:["A. 变性使肽键断裂","B. 序列含折叠信息","C. 折叠完全随机","D. 二硫键与折叠无关"],a:"B",e:"RNase A变性后可自发复性，说明三级结构信息存在于一级序列中。"},
      {id:"t-s2_ch_mcq_7",q:"Levinthal悖论说明（　）",o:["A. 随机搜索可行","B. 折叠不需能量","C. 折叠有路径","D. 折叠生成肽键"],a:"C",e:"蛋白质不能随机搜索所有构象，折叠必有一定路径和机制。"},
      {id:"t-s2_ch_mcq_8",q:"分子伴侣GroEL/ES的主要作用是（　）",o:["A. 催化肽键形成","B. 降解错误蛋白","C. 合成ATP","D. ATP隔离腔助折叠"],a:"D",e:"GroEL/ES利用ATP提供隔离腔，帮助未折叠蛋白正确折叠。"},
      {id:"t-s2_ch_mcq_9",q:"蛋白质二硫键异构酶PDI的主要功能是（　）",o:["A. 催化二硫键交换","B. 切割肽键","C. 合成DNA","D. 催化糖基化"],a:"A",e:"PDI催化二硫键形成、断裂与交换，帮助正确配对。"},
      {id:"t-s2_ch_mcq_10",q:"关于朊病毒致病机制，正确的是（　）",o:["A. DNA突变致病","B. PrPC构象转变","C. 细菌感染致病","D. RNA复制传播"],a:"B",e:"PrP^Sc诱导正常PrP^C发生构象转变，导致朊病毒病。"},
      {id:"t-struct2_add_mcq_1",q:"血红蛋白T态转R态时亚基运动正确的是（　）",o:["A. 完全解离成单体","B. 重排成线状纤维","C. 一αβ固定另一旋转15°","D. 血红素脱落后结合"],a:"C",e:"T→R转变时一个αβ原体相对固定，另一个旋转约15°。"},
      {id:"t-struct2_add_mcq_2",q:"2,3-BPG对血红蛋白的调节方式是（　）",o:["A. 结合血红素促氧","B. 结合α链稳R态","C. 催化血红素合成","D. 结合β链稳T态"],a:"D",e:"2,3-BPG结合β链稳定T态，降低Hb对O2的亲和力。"},
      {id:"t-struct2_add_mcq_3",q:"CO中毒皮肤黏膜呈樱桃红色的原因是（　）",o:["A. HbCO鲜红/pO2正常","B. 胆红素升高黄染","C. 红细胞显著增多","D. 高铁Hb青紫"],a:"A",e:"HbCO呈鲜红色，皮肤黏膜樱桃红，动脉血pO2可正常。"},
      {id:"t-struct2_add_mcq_4",q:"HbS脱氧时聚合的分子基础是（　）",o:["A. α6 Val→Glu","B. β6 Glu→Val","C. β链完全缺失","D. Fe2+氧化为Fe3+"],a:"B",e:"HbS为β6 Glu→Val，脱氧时Val6结合邻近Hb的Phe85/Leu88导致聚合。"},
      {id:"t-struct2_add_mcq_5",q:"阿尔茨海默病淀粉样沉积与哪项关系最密切（　）",o:["A. Hb形成α螺旋","B. 胶原三股螺旋","C. Aβ形成β折叠聚集","D. Mb结合储氧"],a:"C",e:"Aβ肽形成富β折叠的淀粉样纤维和聚集体，与阿尔茨海默病相关。"},
      {id:"t-struct2_add_mcq_6",q:"GroEL/ES帮助折叠时直接提供的是（　）",o:["A. 催化肽键形成","B. 催化二硫键氧化","C. 催化糖基化","D. ATP隔离腔"],a:"D",e:"GroEL/ES提供ATP驱动的隔离腔，防止错误聚集并帮助折叠。"}
    ],
    "t-struct1": [
      {id:"t-struct1_ch_mcq_1",q:"维持蛋白质三维结构的主要驱动力是（　）",o:["A. 氢键","B. 疏水作用","C. 盐键","D. 范德华力"],a:"B",e:"疏水相互作用是维持球状蛋白三维结构的主要驱动力。"},
      {id:"t-struct1_ch_mcq_2",q:"关于氢键，正确的是（　）",o:["A. 有方向饱和性","B. 共价键强于肽键","C. 仅存于侧链间","D. 无方向性可自由转"],a:"A",e:"氢键有方向性和饱和性，供体多为N—H等。"},
      {id:"t-struct1_ch_mcq_3",q:"α-螺旋主链氢键形成方式是（　）",o:["A. i→i+2","B. i→i+3","C. i→i+4","D. 相邻肽键"],a:"C",e:"α-螺旋中第i位残基C=O与第i+4位N—H形成氢键。"},
      {id:"t-struct1_ch_mcq_4",q:"平行与反平行β片层的氢键方向是（　）",o:["A. 两者相同","B. 平行垂直/反平行倾斜","C. 仅反平行可形成","D. 平行倾斜/反平行近垂直"],a:"D",e:"平行β片层氢键倾斜，反平行β片层氢键近乎垂直链方向。"},
      {id:"t-struct1_ch_mcq_5",q:"常连接β链并出现在球状蛋白表面的是（　）",o:["A. β-转角","B. α-螺旋","C. β-折叠","D. 卷曲螺旋"],a:"A",e:"β-转角常连接β链，多位于球状蛋白表面。"},
      {id:"t-struct1_ch_mcq_6",q:"Ramachandran图横纵坐标分别是（　）",o:["A. 键长/键角","B. φ/ψ二面角","C. pH/pI","D. 分子量/电荷"],a:"B",e:"Ramachandran图以主链φ、ψ二面角为坐标。"},
      {id:"t-struct1_ch_mcq_7",q:"最不利于形成α-螺旋的氨基酸是（　）",o:["A. 甘氨酸","B. 丙氨酸","C. 亮氨酸","D. 脯氨酸"],a:"D",e:"脯氨酸破坏α-螺旋主链氢键并产生空间位阻。"},
      {id:"t-struct1_ch_mcq_8",q:"两条α-螺旋相互缠绕形成的结构是（　）",o:["A. β桶","B. β转角","C. 卷曲螺旋","D. 锌指"],a:"C",e:"α-角蛋白中两条α-螺旋缠绕形成卷曲螺旋。"},
      {id:"t-struct1_ch_mcq_9",q:"丝心蛋白主要二级结构是（　）",o:["A. 堆叠β折叠","B. α螺旋","C. β转角","D. 无规卷曲"],a:"A",e:"丝心蛋白主要由堆叠的反平行β-折叠构成。"},
      {id:"t-struct1_ch_mcq_10",q:"二硫键在蛋白质结构中的作用是（　）",o:["A. 仅维持一级","B. 形成α螺旋","C. 共价交联稳定构象","D. 使蛋白变性"],a:"C",e:"二硫键为共价交联，稳定三级/四级结构。"},
      {id:"t-struct1_add_mcq_1",q:"α-螺旋的螺旋偶极方向是（　）",o:["A. N负C正","B. 两端不带电","C. 侧链带正电","D. N正C负"],a:"D",e:"α-螺旋N端带部分正电，C端带部分负电。"},
      {id:"t-struct1_add_mcq_2",q:"β-凸起是指（　）",o:["A. α螺旋局部弯曲","B. β折叠多一残基突起","C. β转角别名","D. 卷曲螺旋"],a:"B",e:"β-凸起是β折叠中局部多出一个残基形成的突起。"},
      {id:"t-struct1_add_mcq_3",q:"胶原三股螺旋常见三残基重复是（　）",o:["A. Ala-Gly-Gly","B. Pro-Pro-Gly","C. Gly-Pro-Pro","D. Gly-X-Y"],a:"D",e:"胶原蛋白常见Gly-X-Y三残基重复序列。"}
    ],
    "t-primary": [
      {id:"t-primary_ch_mcq_1",q:"关于肽键，叙述正确的是（　）",o:["A. C—N单键自由旋转","B. 两羧基脱水缩合","C. 完全为C—N双键","D. 部分双键不可自由旋转"],a:"D",e:"肽键C—N具有部分双键性质，不能自由旋转；由氨基与羧基脱水缩合形成。"},
      {id:"t-primary_ch_mcq_2",q:"肽平面包括的原子是（　）",o:["A. C/O/N/H与两侧α-C共6原子","B. 仅C、N同平面","C. 两侧α-C与R基共6原子","D. 两个完整氨基酸共6原子"],a:"A",e:"肽平面由肽键C、O、N、H及两侧α-C共6个原子组成。"},
      {id:"t-primary_ch_mcq_3",q:"除脯氨酸外，肽键最常见构象是（　）",o:["A. 顺式","B. 反式","C. 左旋","D. 无规"],a:"B",e:"肽键通常为反式构象以避免侧链空间位阻；脯氨酸前常可顺式。"},
      {id:"t-primary_ch_mcq_4",q:"用于标记并测定肽链N端的是（　）",o:["A. 羧肽酶A","B. 溴化氰","C. 异硫氰酸苯酯","D. 过甲酸"],a:"C",e:"异硫氰酸苯酯(PITC)用于Edman法标记并测定N端。"},
      {id:"t-primary_ch_mcq_5",q:"溴化氰专一性切割的肽键是（　）",o:["A. Met羧基侧","B. Lys/Arg羧基侧","C. 芳香族羧基侧","D. Asn-Gly之间"],a:"A",e:"CNBr专一性切割甲硫氨酸羧基侧的肽键。"},
      {id:"t-primary_ch_mcq_6",q:"胰蛋白酶水解产生的肽段C端通常是（　）",o:["A. Asp/Glu","B. Lys/Arg","C. Met","D. Pro"],a:"B",e:"胰蛋白酶切开Lys或Arg羧基侧肽键，产物C端为Lys/Arg。"},
      {id:"t-primary_ch_mcq_7",q:"测定C端氨基酸常用（　）",o:["A. 胰蛋白酶","B. 胃蛋白酶","C. 核糖核酸酶","D. 羧肽酶"],a:"D",e:"羧肽酶从C端逐个水解氨基酸，用于测定C端序列。"},
      {id:"t-primary_ch_mcq_8",q:"对角线电泳用于确定（　）",o:["A. N端","B. 氨基酸组成","C. 二硫键位置","D. 肽键键长"],a:"C",e:"对角线电泳通过二硫键断裂前后肽段迁移变化确定二硫键位置。"},
      {id:"t-primary_ch_mcq_9",q:"牛胰岛素A、B链间及链内二硫键总数是（　）",o:["A. 3对","B. 1对","C. 2对","D. 4对"],a:"A",e:"牛胰岛素共有3对二硫键：2对链间和1对链内。"},
      {id:"t-primary_ch_mcq_10",q:"比较不同物种细胞色素c，亲缘越近通常（　）",o:["A. 序列差异越大","B. 序列差异越小","C. 序列完全相同","D. 分子量越大"],a:"B",e:"亲缘关系越近，细胞色素c的氨基酸序列差异通常越小。"},
      {id:"t-primary_add_mcq_1",q:"谷胱甘肽的组成和特殊肽键是（　）",o:["A. α-Glu-Cys-Gly","B. GSSG","C. γ-Glu-Cys-Gly","D. Tyr-Gly-Gly-Phe-Met"],a:"C",e:"谷胱甘肽为γ-Glu-Cys-Gly，含γ-谷氨酰键。"},
      {id:"t-primary_add_mcq_2",q:"甲硫氨酸脑啡肽的序列是（　）",o:["A. Tyr-Gly-Phe-Met","B. Phe-Gly-Gly-Tyr-Met","C. Tyr-Gly-Gly-Met-Phe","D. Tyr-Gly-Gly-Phe-Met"],a:"D",e:"甲硫氨酸脑啡肽序列为Tyr-Gly-Gly-Phe-Met。"},
      {id:"t-primary_add_mcq_3",q:"牛胰核糖核酸酶A分子内二硫键对数是（　）",o:["A. 4对","B. 2对","C. 3对","D. 5对"],a:"A",e:"牛胰核糖核酸酶A含4对二硫键。"},
      {id:"t-primary_add_mcq_4",q:"重叠肽法主要用于（　）",o:["A. N端测定","B. 肽段次序","C. C端测定","D. 二硫键位置"],a:"B",e:"重叠肽法通过不同肽段重叠关系确定肽段在原链中的次序。"}
    ],
    "t-aa": [
      {id:"t-aa_ch_mcq_1",q:"下列标准氨基酸中没有手性α-碳的是（　）",o:["A. 丙氨酸","B. 缬氨酸","C. 丝氨酸","D. 甘氨酸"],a:"D",e:"甘氨酸的α-碳连接两个H，不具手性。"},
      {id:"t-aa_ch_mcq_2",q:"生理pH下侧链带负电荷的是（　）",o:["A. 赖氨酸","B. 天冬氨酸","C. 组氨酸","D. 半胱氨酸"],a:"B",e:"天冬氨酸侧链羧基在生理pH下解离带负电。"},
      {id:"t-aa_ch_mcq_3",q:"含巯基并可氧化形成二硫键的是（　）",o:["A. 半胱氨酸","B. 丝氨酸","C. 甲硫氨酸","D. 苏氨酸"],a:"A",e:"半胱氨酸含巯基，两个半胱氨酸可氧化形成二硫键。"},
      {id:"t-aa_ch_mcq_4",q:"侧链含咪唑基、pKa约6.0的是（　）",o:["A. 赖氨酸","B. 精氨酸","C. 组氨酸","D. 色氨酸"],a:"C",e:"组氨酸侧链含咪唑基，pKa约6.0，常参与酸碱催化。"},
      {id:"t-aa_ch_mcq_5",q:"侧链含吲哚环的是（　）",o:["A. 苯丙氨酸","B. 色氨酸","C. 酪氨酸","D. 组氨酸"],a:"B",e:"色氨酸侧链含吲哚环。"},
      {id:"t-aa_ch_mcq_6",q:"脯氨酸与一般α-氨基酸的不同点是（　）",o:["A. 不含羧基","B. 不含侧链","C. 无手性α-碳","D. α-氨基成环无游离氨基"],a:"D",e:"脯氨酸的α-氨基参与成环，无游离α-氨基，属于亚氨基酸。"},
      {id:"t-aa_ch_mcq_7",q:"最可能出现在酶活性中心参与酸碱催化的是（　）",o:["A. 组氨酸","B. 甘氨酸","C. 缬氨酸","D. 亮氨酸"],a:"A",e:"组氨酸咪唑基pKa接近生理pH，易参与质子转移和酸碱催化。"},
      {id:"t-aa_ch_mcq_8",q:"下列都属于支链氨基酸的是（　）",o:["A. Gly/Ala/Pro","B. Ser/Thr/Cys","C. Val/Leu/Ile","D. Lys/Arg/His"],a:"C",e:"Val、Leu、Ile为支链氨基酸。"},
      {id:"t-aa_ch_mcq_9",q:"Edman降解测N端使用的试剂和产物是（　）",o:["A. DNFB/DNP-aa","B. PITC/PTH-aa","C. 茚三酮/紫色物","D. 丹磺酰氯/DNS-aa"],a:"B",e:"Edman降解法用PITC与N端反应，生成PTH-氨基酸。"},
      {id:"t-aa_ch_mcq_10",q:"关于氨基酸层析，正确的是（　）",o:["A. 阳离子交换结合正电aa","B. 纸层析只按大小","C. 凝胶过滤按电荷","D. Rf与性质无关"],a:"A",e:"阳离子交换树脂可结合带正电荷的氨基酸，再按电荷差异洗脱。"},
      {id:"t-aa_ch_mcq_11",q:"氨基酸在pH=pI时（　）",o:["A. 净带正电","B. 净带负电","C. 溶解度最高","D. 净电荷为零"],a:"D",e:"等电点时氨基酸净电荷为零，在电场中不迁移。"},
      {id:"t-aa_add_mcq_2",q:"茚三酮与α-氨基酸反应通常呈（　）",o:["A. 砖红色","B. 绿色","C. 紫蓝色","D. 黄色"],a:"C",e:"茚三酮与α-氨基酸反应生成紫蓝色化合物。"},
      {id:"t-aa_add_mcq_3",q:"薄层层析中Rf值是指（　）",o:["A. 溶剂前沿/斑点距离","B. 斑点面积/原点面积","C. 溶剂前沿/固定相高度","D. 原点至斑点/原点至溶剂前沿"],a:"D",e:"Rf=原点至斑点距离÷原点至溶剂前沿距离。"}
    ],
    "t-intro": [
      {id:"t-intro_ch_mcq_1",q:"生物化学的核心研究内容是（　）",o:["A. 生命现象的化学本质","B. 仅有机小分子","C. 仅遗传信息传递","D. 仅酶促动力学"],a:"A",e:"生物化学是用化学的理论和方法研究生命现象的科学，涵盖生物分子结构、代谢和遗传信息。"},
      {id:"t-intro_ch_mcq_2",q:"生物化学发展三阶段的正确顺序是（　）",o:["A. 动态→静态→分子","B. 静态→动态→分子","C. 分子→静态→动态","D. 静态→分子→动态"],a:"B",e:"生物化学发展顺序为静态生化→动态生化→分子生物学。"},
      {id:"t-intro_ch_mcq_3",q:"我国1965年首次人工合成的活性蛋白质是（　）",o:["A. 牛胰核糖核酸酶","B. 肌红蛋白","C. 结晶牛胰岛素","D. 血红蛋白"],a:"C",e:"1965年我国科学家首次人工合成结晶牛胰岛素。"},
      {id:"t-intro_ch_mcq_4",q:"Avery转化实验中破坏转化活性的是（　）",o:["A. 蛋白酶","B. RNA酶","C. 淀粉酶","D. DNA酶"],a:"D",e:"DNA酶破坏DNA后转化活性消失，证明DNA是转化因子。"},
      {id:"t-intro_ch_mcq_5",q:"Hershey-Chase实验中32P和35S的结果是（　）",o:["A. 32P入菌/35S留外壳","B. 35S入菌/32P留外壳","C. 两者均入菌","D. 两者均留外壳"],a:"A",e:"32P标记DNA进入细菌，35S标记蛋白质留在外壳，证明DNA是遗传物质。"},
      {id:"t-intro_ch_mcq_6",q:"关于DNA双螺旋，错误的是（　）",o:["A. 两条链反向平行","B. 右手双螺旋","C. 碱基互补配对","D. 两条链同向平行"],a:"D",e:"DNA双螺旋两条链反向平行，不是同向平行。"},
      {id:"t-intro_ch_mcq_7",q:"关于中心法则和序列假说，正确的是（　）",o:["A. 蛋白质可反向合成DNA","B. 核酸序列决定蛋白序列","C. 仅DNA→RNA→蛋白无例外","D. 蛋白质是遗传模板"],a:"B",e:"序列假说认为核酸的碱基序列决定蛋白质的氨基酸序列。"},
      {id:"t-intro_ch_mcq_8",q:"某样品蛋白氮10 g，按平均含氮16%估算蛋白质量约为（　）",o:["A. 16 g","B. 60 g","C. 62.5 g","D. 6.25 g"],a:"C",e:"蛋白质含量=蛋白氮/16%=10/0.16=62.5 g。"},
      {id:"t-intro_ch_mcq_9",q:"下列不属于按分子形状分类的是（　）",o:["A. 球状蛋白质","B. 纤维状蛋白质","C. 膜蛋白","D. 简单蛋白质"],a:"D",e:"按形状分为球状、纤维状和膜蛋白；简单蛋白质是按组成分类。"},
      {id:"t-intro_ch_mcq_10",q:"关于Mb与Hb，叙述正确的是（　）",o:["A. Mb四聚体/Hb单链","B. Mb单链153aa/Hb四聚体","C. 两者均四聚体","D. Mb运氧/Hb储氧"],a:"B",e:"Mb为单链153个氨基酸，Hb为α2β2四聚体。"},
      {id:"t-intro_ch_mcq_11",q:"生物化学研究内容主要包括（　）",o:["A. 结构/代谢/遗传信息","B. 仅糖脂维生素","C. 仅蛋白与酶","D. 仅DNA/RNA复制"],a:"A",e:"生物化学主要研究生物分子结构、代谢与能量转换、遗传信息传递。"},
      {id:"t-intro_add_mcq_2",q:"下列不属于蛋白质主要功能的是（　）",o:["A. 催化反应","B. 运输物质","C. 储存遗传信息","D. 免疫防御"],a:"C",e:"遗传信息主要由核酸储存；蛋白质功能包括催化、运输和免疫等。"}
    ]
  };
  function ensureTeacherExamStyle(ch) {
    if (!ch || String(ch.id || "").indexOf("t-") !== 0 || ch.__examStyled) return; ch.__examStyled = true;
    var arr = ch.mcq || [], target = 0;
    var ovm = BC_TEACHER_MCQ_OVERRIDE[ch.id];
    if (ovm) {
      arr.forEach(function (q) { ovm.forEach(function (r) { if (r.id === q.id) Object.assign(q, r); }); });
    }
    if (!ovm || ch.id === "t-review12") arr.forEach(function (q) {
      if (!q || !q.o || q.o.length < 2) return;
      var mi = String(q.a || "").trim().toUpperCase().charCodeAt(0) - 65; if (mi < 0 || mi >= q.o.length) return;
      var texts = q.o.map(function (x) { return String(x).replace(/^[A-D][.、．]\s*/, ""); });
      var t = target % Math.min(4, texts.length); target++;
      if (mi !== t) { var tmp = texts[t]; texts[t] = texts[mi]; texts[mi] = tmp; }
      q.o = texts.map(function (x, i) { return String.fromCharCode(65 + i) + ". " + x; });
      q.a = String.fromCharCode(65 + t);
    });
    try {
      var mk = "biochem_teacherExamV" + (ch.id === "t-review12" ? "3" : "2") + ":" + ch.id;
      if (localStorage.getItem(mk) !== "1") {
        localStorage.removeItem(skey(ch.id, "mcq"));
        var wl = jget(skey(ch.id, "wrong"), []), ids = {};
        arr.forEach(function (q) { if (q && q.id) ids[q.id] = 1; });
        if (Array.isArray(wl)) wl = wl.filter(function (e) { return !e || !ids[e.id]; });
        jset(skey(ch.id, "wrong"), wl);
        localStorage.setItem(mk, "1");
      }
    } catch (e) { }
  }
  var CTS_TYPES = [["mcq", "选择题"], ["judge", "判断题"], ["fill", "填空题"], ["term", "名词解释"], ["short", "简答题"], ["calc", "论述/推导/计算"]];
  function chapterTestStatus(cid, q, kind) {
    if (kind === "mcq") {
      var r = mcqStore(cid)[q.id]; if (!r || r.last == null || r.last === "") return { done: false, ok: false };
      var chosen = String(r.last), ans = String(q.a || "").trim();
      var ok = mcqIsMulti(q) ? chosen.split("").filter(Boolean).sort().join("") === mcqLetterList(q).join("") : chosen === ans;
      return { done: true, ok: ok };
    }
    if (kind === "judge") {
      var r2 = judgeStore(cid)[q.id]; if (!r2 || r2.last == null || r2.last === "") return { done: false, ok: false };
      return { done: true, ok: String(r2.last) === String(q.a || "").trim() };
    }
    if (kind === "fill") {
      var r3 = fillStore(cid)[q.id]; if (!r3 || r3.last == null || r3.last === "") return { done: false, ok: false };
      return { done: true, ok: fuzzyMatch(q.a, r3.last) };
    }
    var r4 = selfStore(cid)[q.id];
    if (!r4 || !r4.state) return { done: false, ok: false };
    return { done: true, ok: r4.state === "ok" };
  }
  function renderChapterTestStats(cid, ch, host) {
    if (!host) return;
    var rows = [], total = 0, done = 0, okN = 0;
    var byType = {};
    CTS_TYPES.forEach(function (t) {
      byType[t[0]] = { label: t[1], total: 0, done: 0, ok: 0 };
      (ch[t[0]] || []).forEach(function (q) {
        var st = chapterTestStatus(cid, q, t[0]);
        total++; byType[t[0]].total++;
        if (st.done) { done++; byType[t[0]].done++; if (st.ok) { okN++; byType[t[0]].ok++; } }
        rows.push({ kind: t[0], label: t[1], q: q, done: st.done, ok: st.ok });
      });
    });
    var rate = done ? Math.round(okN * 100 / done) : null;
    var html = '<h3 style="margin-top:0">📊 本章章节测试 · 做题记录与知识点掌握度</h3>' +
      '<p><span class="pill">已做 ' + done + "/" + total + '</span>' +
      '<span class="pill">答对 ' + okN + '</span>' +
      '<span class="pill">答错 ' + (done - okN) + '</span>' +
      '<span class="pill">未做 ' + (total - done) + '</span>' +
      '<span class="pill">正确率 ' + (rate == null ? "—" : rate + "%") + '</span></p>';
    html += '<table class="tbl"><thead><tr><th>题型</th><th>已做/总数</th><th>答对</th><th>正确率</th></tr></thead><tbody>';
    CTS_TYPES.forEach(function (t) {
      var b = byType[t[0]]; if (!b.total) return;
      html += '<tr><td>' + esc(b.label) + '</td><td>' + b.done + "/" + b.total + '</td><td>' + b.ok + '</td><td>' + (b.done ? Math.round(b.ok * 100 / b.done) + "%" : "—") + '</td></tr>';
    });
    html += '</tbody></table><h4 style="margin:12px 0 6px;color:var(--blue)">🎯 知识点掌握度（按题）</h4><div class="cts-kps">';
    rows.forEach(function (it, idx) {
      var cls = it.done ? (it.ok ? "cts-ok" : "cts-bad") : "cts-todo";
      var st = it.done ? (it.ok ? "已掌握" : "待巩固") : "未做";
      var kp = String(it.q.knowledge || it.q.e || it.q.def || it.q.q || "").replace(/\s+/g, " ");
      if (kp.length > 74) kp = kp.slice(0, 74) + "…";
      html += '<a class="cts-kp ' + cls + '" href="#q_' + esc(it.q.id) + '" title="' + esc(kp) + '"><span class="cts-idx">' + (idx + 1) + '</span><span class="cts-tag">' + esc(it.label) + '</span><span class="cts-state">' + st + '</span><span class="cts-txt">' + esc(kp) + '</span></a>';
    });
    html += '</div><p class="hint" style="margin-top:8px">点任一行可跳到该题；状态按最近一次作答统计。未做题显示“未做”。</p>';
    host.innerHTML = html;
  }
  function renderPdfOriginal(ch) {
    if (!ch || !ch.pdfOriginal) return null;
    var sec = el("section", "pdf-orig"); sec.id = "pdf-original";
    sec.appendChild(el("h2", "", "📄 PDF原文字（老师知识要点原文）"));
    var pre = el("pre", "pdf-orig-text", ch.pdfOriginal); sec.appendChild(pre);
    if (ch.teach) {
      sec.appendChild(el("h3", "", "📚 知识点精讲（学明白再做）"));
      Object.keys(ch.teach).forEach(function (k) {
        var d = el("details", "pdf-teach"); d.id = "teach-" + k;
        d.innerHTML = "<summary>📚 " + esc(k) + " · 知识点精讲</summary><pre class=\"pdf-orig-text\">" + esc(ch.teach[k]) + "</pre>";
        sec.appendChild(d);
      });
    }
    return sec;
  }
  function renderChapterTest(cid, ch) {
    ensureTeacherExamStyle(ch); ensureTeacherCalc(ch);
    var counts = { mcq: (ch.mcq || []).length, judge: (ch.judge || []).length, fill: (ch.fill || []).length, short: (ch.short || []).length, calc: (ch.calc || []).length, term: (ch.term || []).length };
    var total = counts.mcq + counts.judge + counts.fill + counts.short + counts.calc + counts.term;
    if (!total) return null;
    var sec = el("section", "chapter-test"); sec.id = "chapter-test";
    var isTeacherTest = cid.indexOf("t-") === 0;
    sec.appendChild(el("h2", "", "📝 本章章节测试" + (isTeacherTest ? "（老师PPT重点 · 按题型分类）" : "（原书课后题优先）")));
    sec.appendChild(el("p", "hint", isTeacherTest ? "按老师PPT本章重点出题，覆盖选择、判断、填空、名词解释、简答、论述/推导；共 " + total + " 题。" : "第一部分为朱圣庚第4版本章课后题；客观题用于补充检测。共 " + total + " 题。"));
    var prevChapterTestMode = CHAPTER_TEST_MODE;
    CHAPTER_TEST_MODE = isTeacherTest;
    sec.appendChild(el("p", "hint", "PPT按钮仅在已确认对应页码的题显示；未确认题目不显示按钮，避免跳到章节标题页或导读页。"));
    var box = el("details", "test-wrap"); box.open = false;
    box.appendChild(el("summary", "", "展开本章测试（" + total + " 题）"));
    function head(t) { return el("h3", "", t); }
    var no = 0;
    function hn(t) { return head(["一","二","三","四","五","六","七","八"][no++] + "、" + t); }
    function addShort() { if (counts.short) { box.appendChild(hn(isTeacherTest ? "简答题" : "原书课后题（简答/计算）")); addTypePlan(box, "short"); ch.short.forEach(function (q, i) { box.appendChild(renderSelf(cid, q, i + 1, "short")); }); } }
    function addMcq() { if (counts.mcq) { box.appendChild(hn(isTeacherTest ? "选择题（单选点选即时判分；多选选好后提交）" : "补充选择题（单选点选即时判分；多选选好后提交）")); addTypePlan(box, "mcq"); ch.mcq.forEach(function (q, i) { box.appendChild(renderMCQ(cid, q, i + 1)); }); } }
    function addJudge() { if (counts.judge) { box.appendChild(hn(isTeacherTest ? "判断题" : "补充判断题")); addTypePlan(box, "judge"); ch.judge.forEach(function (q, i) { box.appendChild(renderJudge(cid, q, i + 1)); }); } }
    function addFill() { if (counts.fill) { box.appendChild(hn(isTeacherTest ? "填空题" : "补充填空题")); addTypePlan(box, "fill"); ch.fill.forEach(function (q, i) { box.appendChild(renderFill(cid, q, i + 1)); }); } }
    function addTerm() { if (counts.term) { box.appendChild(hn(isTeacherTest ? "名词解释（自评）" : "名词解释（自评）")); addTypePlan(box, "term"); ch.term.forEach(function (q, i) { box.appendChild(renderSelf(cid, q, i + 1, "term")); }); } }
    function addCalc() { if (counts.calc) { box.appendChild(hn(isTeacherTest ? "论述 / 推导 / 计算题（自评）" : "补充论述/计算题（自评）")); addTypePlan(box, "calc"); ch.calc.forEach(function (q, i) { box.appendChild(renderSelf(cid, q, i + 1, "calc")); }); } }
    if (isTeacherTest) { addMcq(); addJudge(); addFill(); addTerm(); addShort(); addCalc(); }
    else { addShort(); addMcq(); addJudge(); addFill(); addTerm(); addCalc(); }
    CHAPTER_TEST_MODE = prevChapterTestMode;
    sec.appendChild(box);
    var bar = el("div", "navbtns");
    var gb = el("button", "navbtn", "📋 本章测试交卷判分"); gb.onclick = function () { mGradeAll(cid); }; bar.appendChild(gb);
    var wb = el("button", "navbtn", "📕 本章错题本"); wb.onclick = function () { openWrongDrawer(cid, ch); }; bar.appendChild(wb);
    var sb = el("button", "navbtn", "📊 学习统计"); sb.onclick = function () { var host = document.getElementById("statsbox"); if (host) { renderStats(cid, ch, host); host.scrollIntoView({ behavior: "smooth" }); } }; bar.appendChild(sb);
    var eb = el("a", "navbtn", "⏱ 进入本章限时测试"); eb.href = (cid.indexOf("t-") === 0 ? (location.pathname.indexOf("/teacher/") >= 0 ? "../exam.html?ch=" : "exam.html?ch=") : "exam.html?ch=") + encodeURIComponent(cid); eb.style.cssText = "width:auto;display:inline-block;text-decoration:none"; bar.appendChild(eb);
    sec.appendChild(bar);
    ensureWrongFab(cid, ch);
    var tshost = el("div", "statsbox chapter-test-stats");
    tshost.id = "chapter-test-stats";
    sec.appendChild(tshost);
    function drawStats() { renderChapterTestStats(cid, ch, tshost); }
    drawStats();
    window.__refreshChapterTestStats = drawStats;
    return sec;
  }

  function coreNav(cid, cls) {
    var core = window.BC_CORE || [];
    var ix = -1;
    for (var i = 0; i < core.length; i++) if (core[i].id === cid) { ix = i; break; }
    if (ix < 0) return null;
    var box = el("div", "chapnav" + (cls ? " " + cls : ""));
    if (ix > 0) {
      var p = el("a", "navbtn", "← 上一章：" + core[ix - 1].id + " " + core[ix - 1].title);
      p.href = core[ix - 1].id + ".html"; box.appendChild(p);
    }
    var home = el("a", "navbtn", "bc01–14 目录");
    home.href = "bc.html"; box.appendChild(home);
    if (ix < core.length - 1) {
      var n = el("a", "navbtn", "下一章：" + core[ix + 1].id + " " + core[ix + 1].title + " →");
      n.href = core[ix + 1].id + ".html"; box.appendChild(n);
    }
    return box;
  }

  function renderChapterBank(cid, ch) {
    var bank = ch.bank || [];
    if (!bank.length) return null;
    var names = { mcq: "选择题", fill: "填空题", judge: "判断题", term: "名词解释", short: "简答题", essay: "论述题" };
    var sec = el("section", "chapter-bank"); sec.id = "chapter-bank";
    sec.appendChild(el("h2", "", "📚 配套题库 · 考研真题精选"));
    sec.appendChild(el("p", "hint", "来自朱圣庚《生物化学》第4版配套题库 · " + esc(ch.title) + "；先作答，再展开答案/解析。共 " + bank.length + " 题。"));
    var bar = el("div", "bank-filters");
    var list = el("div", "bank-list");
    var box = el("details", "bank-wrap"); box.open = true;
    box.appendChild(el("summary", "", "展开配套题库（" + bank.length + " 题）"));
    var active = "all";
    var btns = [];
    function draw() {
      list.innerHTML = "";
      var shown = 0;
      bank.forEach(function (q, i) {
        if (active !== "all" && q.kind !== active) return;
        shown++;
        var item = el("div", "bank-item");
        item.appendChild(el("div", "bank-src", (q.src || "配套题库") + " ｜ 第" + (q.no || i + 1) + "题"));
        if (q.a && (q.kind === "mcq" || q.kind === "fill" || q.kind === "judge")) {
          var ansText = q.a;
          if (q.kind === "mcq" && q.o) {
            var hit = q.o.filter(function (o) { return String(o).trim().charAt(0) === String(q.a).trim(); })[0];
            if (hit) ansText = hit;
            if (!q.oe) {
              var correct0 = String(q.a).trim();
              q.oe = q.o.map(function (o) {
                return String(o).trim().charAt(0) === correct0 ? "正确项：" + o : "错误项：" + o + "，不符合题干所问概念";
              });
            }
          }
          var sol = el("details", "bank-sol");
          sol.innerHTML = '<summary>查看答案与详细解析</summary><div class="bank-ans"><b>答案：</b>' + fmtAns(ansText) + "</div>" +
            (q.e ? '<div class="bank-exp"><b>解析：</b>' + fmtExp(q.e) + "</div>" : '<div class="bank-exp">本题考查该题对应概念，先根据题干条件判断，再用排除法检查其他选项。</div>') +
            (q.oe && q.oe.length ? '<div class="bank-oe"><b>选项分析：</b><ul>' + q.oe.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul></div>" : "");
          item.appendChild(sol);
        }
        if (q.kind === "mcq") item.appendChild(renderMCQ(cid, q, i + 1));
        else if (q.kind === "judge") item.appendChild(renderJudge(cid, q, i + 1));
        else if (q.kind === "fill") item.appendChild(renderFill(cid, q, i + 1));
        else if (q.kind === "term") item.appendChild(renderSelf(cid, q, i + 1, "term"));
        else if (q.kind === "essay") item.appendChild(renderSelf(cid, q, i + 1, "calc"));
        else item.appendChild(renderSelf(cid, q, i + 1, "short"));
        list.appendChild(item);
      });
      if (!shown) list.appendChild(el("p", "empty", "该题型暂无题目。"));
    }
    function addFilter(k, label) {
      var b = el("button", "bank-chip" + (k === "all" ? " on" : ""), label + "（" + bank.filter(function (q) { return k === "all" || q.kind === k; }).length + "）");
      b.onclick = function () { active = k; btns.forEach(function (x) { x.classList.toggle("on", x === b); }); draw(); };
      btns.push(b); bar.appendChild(b);
    }
    addFilter("all", "全部");
    ["mcq", "fill", "judge", "term", "short", "essay"].forEach(function (k) { if (bank.some(function (q) { return q.kind === k; })) addFilter(k, names[k]); });
    box.appendChild(bar); box.appendChild(list); sec.appendChild(box); draw();
    return sec;
  }

  function initSidebarResize(aside, handle) {
    var KEY = PREFIX + "sidebarWidth";
    var MIN = 180, MAX = 520, DEF = 236;
    function apply(w) {
      w = Math.max(MIN, Math.min(MAX, w || DEF));
      aside.style.width = w + "px";
      aside.style.flexBasis = w + "px";
      try { localStorage.setItem(KEY, String(w)); } catch (e) { }
    }
    try {
      var saved = parseInt(localStorage.getItem(KEY) || "0", 10);
      if (saved >= MIN && saved <= MAX) apply(saved);
    } catch (e) { }
    handle.addEventListener("pointerdown", function (e) {
      if (window.innerWidth <= 760) return;
      e.preventDefault();
      var startX = e.clientX, startW = aside.getBoundingClientRect().width;
      document.body.classList.add("resizing-sidebar");
      function move(ev) { apply(startW + ev.clientX - startX); }
      function up() {
        document.body.classList.remove("resizing-sidebar");
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", up);
      }
      document.addEventListener("pointermove", move);
      document.addEventListener("pointerup", up);
    });
    handle.addEventListener("dblclick", function () { apply(DEF); });
  }

  function renderAminoGallery(s) {
    var box = el("div", "aa-gallery");
    box.appendChild(el("div", "ag-h", "🧬 " + (s.galleryTitle || "氨基酸结构卡片")));
    var grid = el("div", "ag-grid");
    (s.gallery || []).forEach(function (g) {
      var item = el("button", "ag-item");
      item.type = "button";
      var im = document.createElement("img");
      im.src = g.img; im.loading = "lazy"; im.alt = g.name + " " + g.code;
      item.appendChild(im);
      var cap = el("div", "ag-cap");
      cap.innerHTML = '<b>' + esc(g.name) + '</b><span>' + esc(g.code) + ' · ' + esc(g.one || "") + '</span><small>' + esc(g.r || "") + '</small>';
      item.appendChild(cap);
      item.onclick = function () { document.getElementById("lbimg").src = g.img; document.getElementById("lightbox").classList.add("on"); };
      grid.appendChild(item);
    });
    box.appendChild(grid);
    return box;
  }

  function renderBcMastery(ch) {
    if (!ch || !ch.bcRefs || !ch.bcRefs.length) return null;
    var sec = el("div", "statsbox");
    sec.appendChild(el("h3", "", "📊 对应 bc 章节掌握度（本机记录）"));
    var note = el("p", "hint", "这里读取你在 bc01–14 对应章节的阅读/答题记录；老师PPT页面的记录单独统计。");
    sec.appendChild(note);
    var grid = el("div", "");
    grid.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;margin-top:8px";
    ch.bcRefs.forEach(function (r) {
      var seen = jget(skey(r.id, "seen"), {}) || {};
      var seenN = Object.keys(seen).filter(function (k) { return seen[k]; }).length;
      var ok = 0, miss = 0, done = 0;
      ["mcq", "judge", "fill", "self"].forEach(function (k) {
        var st = jget(skey(r.id, k), {}) || {};
        Object.keys(st).forEach(function (q) {
          var x = st[q] || {}; if (x.last != null || x.state || x.ok) done++;
          ok += x.ok || 0; miss += x.miss || 0;
        });
      });
      var rate = (ok + miss) ? Math.round(ok * 100 / (ok + miss)) : null;
      var pct = r.slides ? Math.round(seenN * 100 / r.slides) : 0;
      var card = el("div", "");
      card.style.cssText = "border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:var(--soft)";
      card.innerHTML = '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><b><a href="../' + r.id + '.html" style="color:var(--blue)">' + esc(r.id + " · " + r.title) + '</a></b><span style="font-size:11px;color:var(--sub)">' + esc(r.slides + "页 / " + r.q + "题") + '</span></div>' +
        '<div class="prog" style="margin:8px 0 4px"><i style="width:' + pct + '%"></i></div>' +
        '<div style="font-size:12px;color:var(--sub);line-height:1.6">概念已读 ' + seenN + "/" + r.slides + ' ｜ 已作答 ' + done + "/" + r.q + ' ｜ 正确率 ' + (rate == null ? "—" : rate + "%") + '</div>' +
        '<a href="../' + r.id + '.html" style="font-size:12px">去 bc 对应章节补学 →</a>';
      grid.appendChild(card);
    });
    sec.appendChild(grid); return sec;
  }

  function renderChapter(cid) {
    var ch = window.CHAPTERS[cid];
    if (!ch) { document.getElementById("main").innerHTML = "<p>数据未加载。</p>"; return; }
    HW.init(cid);
    touch(cid);
    document.title = ch.title + " · 生物化学";
    var aside = document.getElementById("sidebar"), main = document.getElementById("main");
    var sidebarHandle = el("div", "sidebar-resizer");
    sidebarHandle.title = "拖动调整目录宽度，双击恢复默认";
    aside.parentNode.insertBefore(sidebarHandle, aside.nextSibling);
    initSidebarResize(aside, sidebarHandle);
    if (cid.indexOf("t-") === 0) {
      aside.innerHTML = '<div class="ttl">' + esc(ch.title) + '</div><a href="index.html">← 老师PPT教程目录</a><a href="../index.html">← 生物化学主页</a><a href="#chapter-test">📝 本章自测</a><a href="#chapter-bank">📚 配套题库</a>';
      var tbar = el("div", "navbtns");
      var twb = el("button", "navbtn", "📕 本章错题本"); twb.onclick = function () { openWrongDrawer(cid, ch); }; tbar.appendChild(twb);
      var tsb = el("button", "navbtn", "📊 学习统计"); tsb.onclick = function () { var host = document.getElementById("statsbox"); if (host) { renderStats(cid, ch, host); host.scrollIntoView({ behavior: "smooth" }); } }; tbar.appendChild(tsb);
      aside.appendChild(tbar);
    } else {
      aside.innerHTML = '<div class="ttl">' + esc(ch.title) + '</div><a href="bc.html">← bc01–14 目录</a><a href="index.html">旧版首页</a><a href="learn.html">📚 36章详细目录</a><a href="textbook.html">📚 教材对照表</a><a href="glossary.html">📖 术语表</a><a href="review.html">🔁 今日复习</a><a href="flashcards.html?ch=' + esc(cid) + '">🃏 闪卡</a><a href="diag.html?ch=' + esc(cid) + '">🩺 本章诊断测</a><a href="exam.html?ch=' + esc(cid) + '">📝 本章测试（期末风格）</a><a href="exam.html">📝 全站模拟测验</a>';
    }
    var cn = coreNav(cid, "side"); if (cn) aside.appendChild(cn);
    var findBox = document.createElement("div");
    findBox.style.cssText = "margin:8px 0;padding:8px;border:1px solid #d7e0ea;border-radius:8px;background:#f7fafc";
    findBox.innerHTML = '<input id="chfind" type="search" placeholder="搜索本页标题/关键词，如：诊断页、pI、Hill" style="width:100%;box-sizing:border-box;padding:6px 8px;border:1px solid #c9d6e3;border-radius:6px"><div id="chfindres" style="font-size:12px;margin-top:6px;max-height:180px;overflow:auto"></div>';
    aside.appendChild(findBox);
    var findInput = findBox.querySelector("#chfind"), findRes = findBox.querySelector("#chfindres"), findMod = ch.modules[0];
    findInput.oninput = function () {
      var q = (this.value || "").trim().toLowerCase();
      if (!q) { findRes.innerHTML = ""; return; }
      var hits = [];
      (findMod.slides || []).forEach(function (s) {
        var hay = (s.title || "") + " " + (s.notes || "") + " " + ((s.points || []).join(" ")) + " " + (s.table ? JSON.stringify(s.table) : "");
        if (hay.toLowerCase().indexOf(q) >= 0) hits.push(s);
      });
      findRes.innerHTML = hits.length ? hits.slice(0, 25).map(function (s) {
        return '<a class="sub" style="display:block;padding:3px 0;text-decoration:none" href="#s_' + cid + '_s0_' + s.i + '">' + (s.i + 1) + '. ' + esc(s.title || ("第" + (s.i + 1) + "页")) + '</a>';
      }).join("") + (hits.length > 25 ? '<div style="color:#667">仅显示前25条，请更具体搜索</div>' : "") : '<div style="color:#667">没有匹配</div>';
    };
    if (window.BOOKTOC && window.BOOKTOC[cid] && !(ch.toc && ch.toc.length)) {
      var bt = window.BOOKTOC[cid];
      var nsub = 0;
      (bt.sections || []).forEach(function (sec) { nsub += (sec.subs || []).length; });
      var bookBox = el("details", "toc-book");
      bookBox.open = true;
      var secHtml = "";
      (bt.sections || []).forEach(function (sec, i) {
        var pg = sec.page > 0 ? ("p" + sec.page) : "页码待核";
        var subs = sec.subs || [];
        var sh = '<summary>' + esc(sec.title || "") + '<span class="toc-meta">' + pg + '</span></summary>';
        if (subs.length) {
          sh += '<div class="book-sub-list">' + subs.map(function (z) {
            var zp = z.page > 0 ? ("p" + z.page) : "—";
            return '<div class="book-sub"><span>' + esc(z.title || "") + '</span><em>' + zp + '</em></div>';
          }).join("") + '</div>';
        }
        var sd = el("details", "toc-block");
        if (i === 0) sd.open = true;
        sd.innerHTML = sh;
        bookBox.appendChild(sd);
      });
      var bookA = el("a", "sub book-all", "📚 查看36章总目录");
      bookA.href = "learn.html#ch-" + cid;
      bookBox.appendChild(bookA);
      bookBox.insertAdjacentHTML("afterbegin", '<summary>📚 本章原书目录（' + (bt.sections || []).length + '节 / ' + nsub + '子节）</summary>');
      aside.appendChild(bookBox);
    }

    aside.appendChild(el("div", "grp", (ch.toc || ch.guide) && (ch.toc || ch.guide).length ? "本章知识块（" + (ch.toc || ch.guide).length + "）" : "各模块（概念 + 考题）"));
    if (ch.toc && ch.toc.length) {
      var tocMod = ch.modules[0];
      ch.toc.forEach(function (b, bi) {
        var bd = el("details", "toc-block");
        if (bi === 0) bd.open = true;
        var h = "<summary>" + esc(b.title || ("知识块" + (bi + 1))) + '<span class="toc-meta">' + (b.start + 1) + "–" + b.end + "页</span></summary>";
        (b.items || []).forEach(function (it, ii) {
          h += '<details class="toc-subgroup"' + (bi === 0 && ii === 0 ? " open" : "") + "><summary>" + esc(it.title || "") + "</summary>";
          for (var si = it.start; si < it.end; si++) {
            var s = tocMod.slides[si]; if (!s) continue;
            var lt = (si + 1) + ". " + (s.title || ("第" + (si + 1) + "页"));
            h += '<a class="sub" title="' + esc(lt) + '" href="#s_' + cid + '_s0_' + s.i + '">' + esc(lt) + "</a>";
          }
          h += "</details>";
        });
        bd.innerHTML = h; aside.appendChild(bd);
      });
    } else if (ch.guide && ch.guide.length) {
      var guideMod = ch.modules[0];
      ch.guide.forEach(function (g, gi) {
        var start = Math.max(0, g.start || 0);
        var end = (gi + 1 < ch.guide.length && ch.guide[gi + 1].start != null) ? ch.guide[gi + 1].start : guideMod.slides.length;
        end = Math.min(guideMod.slides.length, Math.max(start, end));
        var first = guideMod.slides[start];
        var a = el("a", "", (gi + 1) + ". " + (g.title || "知识块" + (gi + 1)));
        a.href = "#s_" + cid + "_s0_" + (first ? first.i : start);
        aside.appendChild(a);
        var sbox = el("details", "toc-slides");
        sbox.innerHTML = "<summary>📑 " + esc(g.title || ("知识块" + (gi + 1))) + "（" + (end - start) + "页 · " + esc(g.pages || "") + "）</summary>";
        for (var si = start; si < end; si++) {
          var s = guideMod.slides[si];
          var sa = el("a", "sub", (si + 1) + ". " + (s.title || ("第" + (si + 1) + "页")));
          sa.href = "#s_" + cid + "_s0_" + s.i;
          sbox.appendChild(sa);
        }
        aside.appendChild(sbox);
      });
    } else {
      ch.modules.forEach(function (m) {
        var a = el("a", "", esc(m.name)); a.href = "#m" + m.i; aside.appendChild(a);
        var subs = [];
        if (m.mcq && m.mcq.length) subs.push(["m" + m.i + "-mcq", "选择题"]);
        if (m.judge && m.judge.length) subs.push(["m" + m.i + "-judge", "判断题"]);
        if (m.fill && m.fill.length) subs.push(["m" + m.i + "-fill", "填空题"]);
        if (m.short && m.short.length) subs.push(["m" + m.i + "-short", "简答题"]);
        if (m.calc && m.calc.length) subs.push(["m" + m.i + "-calc", "论述/推导"]);
        if (m.term && m.term.length) subs.push(["m" + m.i + "-term", "名词解释"]);
        var sbox = el("details", "toc-slides");
        sbox.innerHTML = "<summary>📑 本模块 PPT / 讲义逐页目录（" + m.slides.length + "页）</summary>";
        m.slides.forEach(function (s, si) {
          var sa = el("a", "sub", (si + 1) + ". " + (s.title || ("第" + (si + 1) + "页")));
          sa.href = "#s_" + cid + "_s" + m.i + "_" + s.i;
          sbox.appendChild(sa);
        });
        aside.appendChild(sbox);
        subs.forEach(function (x) { var sa = el("a", "sub", "· " + x[1]); sa.href = "#" + x[0]; aside.appendChild(sa); });
      });
    }
    if (ch.pptDecks && ch.pptDecks.length) {
      ch.pptDecks.forEach(function (d) {
        var a = el("a", "sub", "🎞 " + d.label);
        a.href = "ppt.html?ch=" + d.deck + "&back=" + encodeURIComponent(d.back || cid);
        aside.appendChild(a);
      });
    } else if (ch.pptDeck) {
      var pptA = el("a", "sub", "🎞 完整" + (ch.pptLang || "") + "PPT原图");
      pptA.href = "ppt.html?ch=" + ch.pptDeck + "&back=" + encodeURIComponent(cid);
      aside.appendChild(pptA);
    }
    if (cid === "bc01") {
      var dl = el("a", "sub", "📥 第1章原书版PPT（自制课件）");
      dl.href = "downloads/bc01-original-style.pptx?v=20261112bd";
      dl.download = "BC01_生命的分子基础_原书版课件.pptx";
      aside.appendChild(dl);
      var d1e = el("a", "sub", "📝 第1章网页题");
      d1e.href = "exercises.html?ch=bc01&v=20261112bd";
      aside.appendChild(d1e);
      var dlp = el("a", "sub", "📄 第1章课件PDF预览");
      dlp.href = "downloads/bc01-original-style.pdf?v=20261112bd";
      dlp.target = "_blank";
      aside.appendChild(dlp);
    }
    if (cid === "bc02") {
      var d2 = el("a", "sub", "📥 第2章AI讲义（PPT）");
      d2.href = "downloads/bc02-ai-style.pptx?v=20261112be";
      d2.download = "BC02_氨基酸肽和蛋白质_AI讲义.pptx";
      aside.appendChild(d2);
      var d2p = el("a", "sub", "📄 第2章AI讲义PDF预览");
      d2p.href = "downloads/bc02-ai-style.pdf?v=20261112be";
      d2p.target = "_blank";
      aside.appendChild(d2p);
      var d2e = el("a", "sub", "📝 第2章网页题");
      d2e.href = "exercises.html?ch=bc02&v=20261112be";
      aside.appendChild(d2e);
    }
    if (cid === "bc03") {
      var d3 = el("a", "sub", "📥 第3章AI讲义（PPT）");
      d3.href = "downloads/bc03-ai-style.pptx?v=20261112bzn";
      d3.download = "BC03_蛋白质的三维结构_AI讲义.pptx";
      aside.appendChild(d3);
      var d3p = el("a", "sub", "📄 第3章AI讲义PDF预览");
      d3p.href = "downloads/bc03-ai-style.pdf?v=20261112bzn";
      d3p.target = "_blank";
      aside.appendChild(d3p);
      var d3e = el("a", "sub", "📝 课后习题（网页题）");
      d3e.href = "exercises.html?ch=bc03&v=20261112bzn";
      aside.appendChild(d3e);
    }
    if (cid === "bc04") {
      var d4 = el("a", "sub", "📥 第4章AI讲义（PPT）");
      d4.href = "downloads/bc04-ai-style.pptx?v=20261112bzn";
      d4.download = "BC04_蛋白质的生物学功能_AI讲义.pptx";
      aside.appendChild(d4);
      var d4p = el("a", "sub", "📄 第4章AI讲义PDF预览");
      d4p.href = "downloads/bc04-ai-style.pdf?v=20261112bzn";
      d4p.target = "_blank";
      aside.appendChild(d4p);
      var d4e = el("a", "sub", "📝 蛋白质功能网页题");
      d4e.href = "exercises.html?ch=bc04&v=20261112bzn";
      aside.appendChild(d4e);
    }
    if (cid === "bc05") {
      var d5 = el("a", "sub", "📥 第5章AI讲义（PPT）");
      d5.href = "downloads/bc05-ai-style.pptx?v=20261112bzn";
      d5.download = "BC05_蛋白质的性质分离纯化和鉴定_AI讲义.pptx";
      aside.appendChild(d5);
      var d5p = el("a", "sub", "📄 第5章AI讲义PDF预览");
      d5p.href = "downloads/bc05-ai-style.pdf?v=20261112bzn";
      d5p.target = "_blank";
      aside.appendChild(d5p);
      var d5e = el("a", "sub", "📝 第5章网页题");
      d5e.href = "exercises.html?ch=bc05&v=20261112bzn";
      aside.appendChild(d5e);
    }
    if (cid === "bc06") {
      var d6 = el("a", "sub", "📥 第6章AI讲义（PPT）");
      d6.href = "downloads/bc06-ai-style.pptx?v=20261112bzn";
      d6.download = "BC06_酶的催化作用_AI讲义.pptx";
      aside.appendChild(d6);
      var d6p = el("a", "sub", "📄 第6章AI讲义PDF预览");
      d6p.href = "downloads/bc06-ai-style.pdf?v=20261112bzn";
      d6p.target = "_blank";
      aside.appendChild(d6p);
      var d6e = el("a", "sub", "📝 第6章网页题");
      d6e.href = "exercises.html?ch=bc06&v=20261112bzn";
      aside.appendChild(d6e);
    }
    if (cid === "bc07") {
      var d7 = el("a", "sub", "📥 第7章AI讲义（PPT）");
      d7.href = "downloads/bc07-ai-style.pptx?v=20261112cbf";
      d7.download = "BC07_酶动力学_AI讲义.pptx";
      aside.appendChild(d7);
      var d7p = el("a", "sub", "📄 第7章AI讲义PDF预览");
      d7p.href = "downloads/bc07-ai-style.pdf?v=20261112cbn";
      d7p.target = "_blank";
      aside.appendChild(d7p);
      var d7e = el("a", "sub", "📝 第7章网页题");
      d7e.href = "exercises.html?ch=bc07&v=20261112cbf";
      aside.appendChild(d7e);
    }
    if (cid === "bc08") {
      var d8 = el("a", "sub", "📥 第8章AI讲义（PPT）");
      d8.href = "downloads/bc08-ai-style.pptx?v=20261112cbf";
      d8.download = "BC08_酶作用机制和酶活性调节_AI讲义.pptx";
      aside.appendChild(d8);
      var d8p = el("a", "sub", "📄 第8章AI讲义PDF预览");
      d8p.href = "downloads/bc08-ai-style.pdf?v=20261112cdw";
      d8p.target = "_blank";
      aside.appendChild(d8p);
      var d8e = el("a", "sub", "📝 第8章网页题");
      d8e.href = "exercises.html?ch=bc08&v=20261112cbf";
      aside.appendChild(d8e);
    }
    if (cid === "bc09") {
      var d9 = el("a", "sub", "📥 第9章AI讲义（PPT）");
      d9.href = "downloads/bc09-ai-style.pptx?v=20261112ceu";
      d9.download = "BC09_糖类和糖生物学_AI讲义.pptx";
      aside.appendChild(d9);
      var d9p = el("a", "sub", "📄 第9章AI讲义PDF预览");
      d9p.href = "downloads/bc09-ai-style.pdf?v=20261112ceu";
      d9p.target = "_blank";
      aside.appendChild(d9p);
      var d9e = el("a", "sub", "📝 第9章网页题");
      d9e.href = "exercises.html?ch=bc09&v=20261112cbf";
      aside.appendChild(d9e);
    }
    if (cid === "bc10") {
      var d10 = el("a", "sub", "📥 第10章AI讲义（PPT）");
      d10.href = "downloads/bc10-ai-style.pptx?v=20261112cbf";
      d10.download = "BC10_脂质和生物膜_AI讲义.pptx";
      aside.appendChild(d10);
      var d10p = el("a", "sub", "📄 第10章AI讲义PDF预览");
      d10p.href = "downloads/bc10-ai-style.pdf?v=20261112cbf";
      d10p.target = "_blank";
      aside.appendChild(d10p);
      var d10e = el("a", "sub", "📝 第10章网页题");
      d10e.href = "exercises.html?ch=bc10&v=20261112cbf";
      aside.appendChild(d10e);
    }
    if (cid === "bc11") {
      var d11 = el("a", "sub", "📥 第11章AI讲义（PPT）");
      d11.href = "downloads/bc11-ai-style.pptx?v=20261112cdj";
      d11.download = "BC11_核酸的结构和功能_AI讲义.pptx";
      aside.appendChild(d11);
      var d11p = el("a", "sub", "📄 第11章AI讲义PDF预览");
      d11p.href = "downloads/bc11-ai-style.pdf?v=20261112cdj";
      d11p.target = "_blank";
      aside.appendChild(d11p);
      var d11e = el("a", "sub", "📝 第11章网页题");
      d11e.href = "exercises.html?ch=bc11&v=20261112cdj";
      aside.appendChild(d11e);
    }
    if (cid === "bc12") {
      var d12 = el("a", "sub", "📥 第12章AI讲义（PPT）");
      d12.href = "downloads/bc12-ai-style.pptx?v=20261112cfd";
      d12.download = "BC12_核酸的物理化学性质和研究方法_AI讲义.pptx";
      aside.appendChild(d12);
      var d12p = el("a", "sub", "📄 第12章AI讲义PDF预览");
      d12p.href = "downloads/bc12-ai-style.pdf?v=20261112cfd";
      d12p.target = "_blank";
      aside.appendChild(d12p);
      var d12e = el("a", "sub", "📝 第12章网页题");
      d12e.href = "exercises.html?ch=bc12&v=20261112cfd";
      aside.appendChild(d12e);
    }
    if (cid === "bc13") {
      var d13 = el("a", "sub", "📥 第13章AI讲义（PPT）");
      d13.href = "downloads/bc13-ai-style.pptx?v=20261112cfp";
      d13.download = "BC13_维生素和辅酶_AI讲义.pptx";
      aside.appendChild(d13);
      var d13p = el("a", "sub", "📄 第13章AI讲义PDF预览");
      d13p.href = "downloads/bc13-ai-style.pdf?v=20261112cfp";
      d13p.target = "_blank";
      aside.appendChild(d13p);
      var d13e = el("a", "sub", "📝 第13章网页题");
      d13e.href = "exercises.html?ch=bc13&v=20261112cfp";
      aside.appendChild(d13e);
    }
    if (cid === "bc14") {
      var d14 = el("a", "sub", "📥 第14章AI讲义（PPT）");
      d14.href = "downloads/bc14-ai-style.pptx?v=20261112cfu";
      d14.download = "BC14_激素和信号转导_AI讲义.pptx";
      aside.appendChild(d14);
      var d14p = el("a", "sub", "📄 第14章AI讲义PDF预览");
      d14p.href = "downloads/bc14-ai-style.pdf?v=20261112cfu";
      d14p.target = "_blank";
      aside.appendChild(d14p);
      var d14e = el("a", "sub", "📝 第14章网页题");
      d14e.href = "exercises.html?ch=bc14&v=20261112cfu";
      aside.appendChild(d14e);
    }
    var ctA = el("a", "sub", "📝 本章章节测试（期末/期中）");
    ctA.href = "#chapter-test"; aside.appendChild(ctA);
    if (ch.bank && ch.bank.length) { var bkA = el("a", "sub", "📚 配套题库 · 考研真题"); bkA.href = "#chapter-bank"; aside.appendChild(bkA); }
    var exA = el("a", "sub", "⏱ 本章限时测试");
    exA.href = (cid.indexOf("t-") === 0 ? "../exam.html?ch=" : "exam.html?ch=") + encodeURIComponent(cid); aside.appendChild(exA);
    var tools = el("div", "navbtns");
    function tb(label, fn) { var b = el("button", "navbtn", label); b.onclick = fn; tools.appendChild(b); }
    tb("📕 本章错题本", function () { openWrongDrawer(cid, ch); });
    tb("📋 交卷判分", function () { mGradeAll(cid); });
    tb("📊 学习统计", function () { renderStats(cid, ch, document.getElementById("statsbox")); document.getElementById("statsbox").scrollIntoView({ behavior: "smooth" }); });
    tb("💾 数据备份", function () { backupChapter(cid); });
    tb("🖨 导出PDF（题目+我的作答）", function () { exportChapterPDF(cid); });
    var rst = el("button", "navbtn", "⬆ 从备份恢复");
    var fi = el("input"); fi.type = "file"; fi.accept = ".json"; fi.style.display = "none";
    fi.onchange = function () { if (fi.files[0]) restoreFile(cid, fi.files[0]); };
    rst.onclick = function () { fi.click(); };
    tools.appendChild(rst); aside.appendChild(tools); aside.appendChild(fi);
    aside.appendChild(el("div", "grp", "进度"));
    var pbar = el("div", "prog"); pbar.innerHTML = "<i></i>"; aside.appendChild(pbar);
    var ptxt = el("div", "hint"); aside.appendChild(ptxt);
    function refreshProgress() { var s = chapterStats(cid, ch); pbar.firstChild.style.width = (s.slides ? Math.round(s.seen * 100 / s.slides) : 0) + "%"; ptxt.textContent = "概念页 " + s.seen + "/" + s.slides + " ｜ 错题 " + s.wrong + " ｜ 待问 " + confusedCount(cid); }

    // hero
    var hero = el("div", "hero");
    hero.innerHTML = "<h1>" + esc(ch.title) + '</h1><div class="tag">' + esc(ch.sub2 || "") + " ｜ 概念逐页 + 全题型练习 + 错题本 + 手写</div>";
    main.appendChild(hero);
    if (ch.bank && ch.bank.length) {
      var bankTop = el("a", "navbtn", "📚 配套题库 · 考研真题（章末，" + ch.bank.length + "题）");
      bankTop.href = "#chapter-bank"; bankTop.style.cssText = "width:auto;display:inline-block;margin:6px 0 10px;text-decoration:none";
      main.appendChild(bankTop);
    }
    main.appendChild(el("div", "hint", "来源标注：原书=原书原文/原意；老师PPT=老师原页；白话辅助=二次解释。学习顺序：主线=AI主讲/精读/学习支持；练习=过程/变式/卡点/专题；查阅=老师原页/原书图卡。已读仅作阅读记录，掌握进度以章节测试和网页题为准。"));

    if (ch.preview) {
      var pv = el("div", "statsbox previewbox");
      pv.innerHTML = '<h3 style="margin:0 0 6px">📖 课前预习导览</h3>' +
        '<p class="pv-main">' + esc(ch.preview.main) + "</p>" +
        '<div class="pv-q">带着这些问题去听课：</div><ol>' +
        (ch.preview.questions || []).map(function (q) { return "<li>" + esc(q) + "</li>"; }).join("") + "</ol>";
      main.appendChild(pv);
    }

    if (ch.guide && ch.guide.length) {
      var gbox = el("div", "statsbox chapter-guide");
      gbox.innerHTML = '<h3 style="margin:0 0 8px">📘 本章知识点透彻讲解</h3><p class="hint" style="margin:0 0 8px">先按下面 ' + ch.guide.length + ' 个知识块理解“是什么、为什么、怎么考”，再进入逐页 PPT 和自测。</p>';
      ch.guide.forEach(function (g, gi) {
        var d = el("details", "guide-item");
        d.open = false;
        var h = '<summary><b>' + esc(g.title || ("知识块" + (gi + 1))) + '</b> <span class="hint">' + esc(g.pages || "") + '</span></summary>';
        h += '<div class="guide-detail">' + esc(g.detail || "").replace(/\n/g, "<br>") + '</div>';
        if (g.points && g.points.length) h += '<div class="guide-points"><b>必须掌握</b><ul>' + g.points.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + '</ul></div>';
        if (g.exam) h += '<div class="guide-exam"><b>考点/易错</b>：' + esc(g.exam) + '</div>';
        if (g.start != null) h += '<div class="guide-link"><a href="#s_' + cid + '_s0_' + g.start + '">跳到对应 PPT 页 →</a></div>';
        d.innerHTML = h; gbox.appendChild(d);
      });
      main.appendChild(gbox);
    }
    var jump = el("a", "navbtn", "📑 跳到PPT逐页");
    jump.href = "#s_" + cid + "_s0_0";
    jump.style.cssText = "width:auto;display:inline-block;margin:6px 0;text-decoration:none";
    main.appendChild(jump);
    var exBtn = el("a", "navbtn", "📝 本章测试（期末风格）");
    if (cid.indexOf("t-") === 0) {
      exBtn.textContent = "📝 本章章节测试（老师PPT重点）";
      exBtn.href = "#chapter-test";
    } else {
      exBtn.href = "exam.html?ch=" + encodeURIComponent(cid);
    }
    exBtn.style.cssText = "width:auto;display:inline-block;margin:6px 0 6px 8px;text-decoration:none;background:#8a3a30;border-color:#8a3a30";
    main.appendChild(exBtn);
    if (Array.isArray(ch.aminoGallery) && ch.aminoGallery.length) {
      var topg = renderAminoGallery({ gallery: ch.aminoGallery, galleryTitle: ch.aminoGalleryTitle || "20种氨基酸结构图鉴" });
      topg.id = "aa-gallery-top";
      main.appendChild(topg);
    }
    var statsbox = el("div", "statsbox"); statsbox.id = "statsbox"; renderStats(cid, ch, statsbox); main.appendChild(statsbox);
    var heat = el("div", "statsbox"); heat.id = "heatmap"; renderHeatmap(cid, ch, heat); main.appendChild(heat);
    if (ch.bcRefs && ch.bcRefs.length) {
      var bcm = renderBcMastery(ch);
      if (bcm) main.appendChild(bcm);
    }
    if (ch.guide) {
      var gd = el("div", "statsbox");
      gd.innerHTML = '<h3 style="margin:0 0 6px">🧭 ' + esc(ch.guide.title || "本节导学") + '</h3>' +
        (ch.guide.summary ? '<p style="margin:0 0 8px">' + esc(ch.guide.summary) + '</p>' : '') +
        (ch.guide.points && ch.guide.points.length ? '<ul style="margin:0 0 8px 20px;padding:0">' + ch.guide.points.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
        (ch.guide.order ? '<p style="margin:0;color:var(--sub);font-size:13px">' + esc(ch.guide.order) + '</p>' : '');
      main.appendChild(gd);
    }

    // concept slides
    var seen = seenStore(cid);
    var qByKp = {};
    ["mcq", "judge", "fill", "short", "calc", "term"].forEach(function (kind) {
      (ch[kind] || []).forEach(function (q) { if (q.kp) { (qByKp[q.kp] = qByKp[q.kp] || []).push({ q: q, kind: kind }); } });
    });
    var animIO = window.IntersectionObserver ? new IntersectionObserver(function (ents) {
      ents.forEach(function (en) { if (en.isIntersecting) { var f = en.target; if (!f.src) f.src = f.getAttribute("data-src"); animIO.unobserve(f); } });
    }, { rootMargin: "500px" }) : null;
    ch.modules.forEach(function (m) {
      var sec = el("section"); sec.id = "m" + m.i;
      sec.appendChild(el("h2", "", esc(m.name)));
      m.slides.forEach(function (s) {
        var key = cid + "_s" + m.i + "_" + s.i;
        var card = el("div", "slide"); card.id = "s_" + key;
        var lv = s.level || "掌握";
        var head = el("div", "sh");
        var imgType = /待逐页视觉复核/.test(String(s.notes || "") + String(s.imageExplain || "")) ? "待复核" : (!s.img ? "讲义" : (/\/bc\d+ppt\//i.test(s.img) ? "老师PPT" : (/\/full\d*\.jpg/i.test(s.img) || /\/note\d*\.jpg/i.test(s.img) ? "笔记原页" : (/\/ppt\d*\.jpg/i.test(s.img) ? "PPT" : "图片"))));
        head.innerHTML = '<span class="t">' + esc(s.title) + '</span><span class="src-type">' + imgType + '</span>' + (s.srcType ? '<span class="src-type">' + esc(s.srcType) + '</span>' : '') + (s.role ? '<span class="src-type">' + esc(s.role) + '</span>' : '') + (s.source ? '<span class="src-type">' + esc(s.source) + '</span>' : '') + '<span class="lv lv-' + esc(lv) + '">' + esc(lv) + "</span>";
        card.appendChild(head);
        var body = el("div", "body");
        if (s.origImg) body.classList.add("dualbody");
        if (s.img) {
          if (s.origImg) {
            var duo = el("div", "dualimg");
            (s.origFirst ? [["原图", s.origImg], ["重绘摘要", s.img]] : [["重绘摘要", s.img], ["原图", s.origImg]]).forEach(function (pair) {
              var fig = el("figure");
              var im = el("img"); im.src = pair[1]; im.loading = "lazy"; im.alt = pair[0];
              im.onclick = function () { document.getElementById("lbimg").src = pair[1]; document.getElementById("lightbox").classList.add("on"); };
              var cap = el("figcaption", "", pair[0]); fig.appendChild(im); fig.appendChild(cap); duo.appendChild(fig);
            });
            body.appendChild(duo);
          } else {
            var img = el("img"); img.src = s.img; img.loading = "lazy"; img.alt = s.title;
            img.onclick = function () { document.getElementById("lbimg").src = s.img; document.getElementById("lightbox").classList.add("on"); };
            body.appendChild(img);
          }
        }
        var textwrap = el("div", "slide-text");
        if (s.imageExplain) {
          var ie = el("div", "img-explain");
          ie.innerHTML = '<div class="ie-h">🖼 PPT图片讲解</div><p>' + esc(s.imageExplain) + "</p>";
          textwrap.appendChild(ie);
        }
        textwrap.appendChild(el("div", "notes-h", "📖 本页PPT详细讲解"));
        textwrap.appendChild(el("div", "notes", esc(s.notes)));
        body.appendChild(textwrap);
        card.appendChild(body);
        if (Array.isArray(s.gallery) && s.gallery.length) card.appendChild(renderAminoGallery(s));
        if (s.points && s.points.length) {
          var pb = el("details", "slide-fold points-fold");
          pb.open = false;
          pb.innerHTML = '<summary>📌 本页掌握知识点</summary><ul>' +
            s.points.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ul>";
          card.appendChild(pb);
        }
        if (s.quizIntro) card.appendChild(renderQuizIntro(s.quizIntro));
        if (s.symbols && s.symbols.length) card.appendChild(renderSymbols(s.symbols));
        if (s.quiz && s.quiz.length) card.appendChild(renderQuizSet(cid, s.quiz, s.quizTitle));
        if (s.quizReview) card.appendChild(renderQuizReview(cid, ch));
        if (s.fig) {
          var fb = el("div", "fignote");
          fb.innerHTML = '<div class="fn-h">🔍 图注解读</div><p>' + esc(s.fig).replace(/\n/g, "<br>") + "</p>";
          card.appendChild(fb);
        }
        if (Array.isArray(s.table) && s.table.length) {
          var tw = el("div", "aa-table");
          var th = '<div class="at-h">📊 ' + esc(s.tableTitle || "数据表") + '</div><div class="at-scroll"><table><thead><tr>';
          s.table[0].forEach(function (h) { th += "<th>" + esc(h) + "</th>"; });
          th += "</tr></thead><tbody>";
          s.table.slice(1).forEach(function (row) { th += "<tr>"; row.forEach(function (c) { th += "<td>" + esc(c) + "</td>"; }); th += "</tr>"; });
          th += "</tbody></table></div>";
          tw.innerHTML = th; card.appendChild(tw);
        }
        var cp = renderCheckpoint(cid, key, qByKp, s);
        if (cp) card.appendChild(cp);
        var ex = renderExamBlock(cid, s, key);
        if (ex) card.appendChild(ex);
        if (s.anim) {
          var aw = el("div", "animwrap");
          aw.appendChild(el("div", "animhead", "🎬 动画演示（在老师原图下方）"));
          var ifr = document.createElement("iframe");
          ifr.className = "animframe"; ifr.loading = "lazy"; ifr.setAttribute("title", s.title);
          ifr.setAttribute("data-src", "anim/" + s.anim + ".html?embed=1&v=20260911f");
          aw.appendChild(ifr); card.appendChild(aw);
          if (animIO) animIO.observe(ifr); else ifr.src = ifr.getAttribute("data-src");
        }
        var db = el("button", "donebtn", seen[key] ? "✓ 已读" : "标记已读");
        if (seen[key]) { card.classList.add("done"); db.classList.add("on"); }
        db.onclick = function () {
          seen[key] = seen[key] ? 0 : 1; jset(skey(cid, "seen"), seen);
          if (seen[key]) {
            bumpTask("read");
            if (!srsGet(key)) srsRate(key, 2);
          }
          card.classList.toggle("done", !!seen[key]); db.classList.toggle("on", !!seen[key]);
          db.textContent = seen[key] ? "✓ 已读" : "标记已读"; refreshProgress();
          if (typeof window.__refreshHeat === "function") window.__refreshHeat();
          if (typeof window.__refreshBlocks === "function") window.__refreshBlocks();
        };
        card.appendChild(db);
        var cfd = confusedStore(cid)[key] || {};
        var cf = el("button", "confbtn" + (isConfused(cid, key) ? " on" : ""), isConfused(cid, key) ? "❓ 待问" : "❓ 没听懂");
        var cnote = el("input", "confnote");
        cnote.placeholder = "哪里不懂？（选填，方便问老师）";
        cnote.value = cfd.note || "";
        cnote.style.display = isConfused(cid, key) ? "block" : "none";
        cnote.oninput = function () { var o = confusedStore(cid); if (o[key]) { o[key].note = cnote.value; setConfusedStore(cid, o); } };
        cf.onclick = function () {
          var on = toggleConfused(cid, key, cnote.value);
          cf.classList.toggle("on", on);
          cf.textContent = on ? "❓ 待问" : "❓ 没听懂";
          cnote.style.display = on ? "block" : "none";
          refreshProgress();
        };
        card.appendChild(cf); card.appendChild(cnote);
        sec.appendChild(card);
      });
      // 本模块考题：概念页后紧跟该模块的全部考题（选择/填空/简答/论述/名词）
      var qWrap = el("div", "modquiz");
      function qh(id, text) { var h = el("h3", "", text); h.id = id; return h; }
      if (m.mcq && m.mcq.length) {
        qWrap.appendChild(qh("m" + m.i + "-mcq", "📝 本模块考题 · 选择题（点选项即时判分）"));
        m.mcq.forEach(function (q, i) { qWrap.appendChild(renderMCQ(cid, q, i + 1)); });
      }
      if (m.judge && m.judge.length) {
        qWrap.appendChild(qh("m" + m.i + "-judge", "📝 本模块考题 · 判断题（点“对/错”即时判分）"));
        m.judge.forEach(function (q, i) { qWrap.appendChild(renderJudge(cid, q, i + 1)); });
      }
      if (m.fill && m.fill.length) {
        qWrap.appendChild(qh("m" + m.i + "-fill", "📝 本模块考题 · 填空题（输入答案，自动模糊判分）"));
        m.fill.forEach(function (q, i) { qWrap.appendChild(renderFill(cid, q, i + 1)); });
      }
      if (m.short && m.short.length) {
        qWrap.appendChild(qh("m" + m.i + "-short", "📝 本模块考题 · 简答题"));
        m.short.forEach(function (q, i) { qWrap.appendChild(renderSelf(cid, q, i + 1, "short")); });
      }
      if (m.calc && m.calc.length) {
        qWrap.appendChild(qh("m" + m.i + "-calc", "📝 本模块考题 · 论述 / 推导题"));
        m.calc.forEach(function (q, i) { qWrap.appendChild(renderSelf(cid, q, i + 1, "calc")); });
      }
      if (m.term && m.term.length) {
        qWrap.appendChild(qh("m" + m.i + "-term", "📝 本模块考题 · 名词解释（含踩分点）"));
        m.term.forEach(function (q, i) { qWrap.appendChild(renderSelf(cid, q, i + 1, "term")); });
      }
      if (qWrap.children.length) sec.appendChild(qWrap);
      main.appendChild(sec);
    });

    var pdfOrig = renderPdfOriginal(ch);
    if (pdfOrig) main.appendChild(pdfOrig);
    var chapterTest = renderChapterTest(cid, ch);
    if (chapterTest) main.appendChild(chapterTest);
    var bankSec = renderChapterBank(cid, ch); if (bankSec) main.appendChild(bankSec);
    var endNav = coreNav(cid, "bottom"); if (endNav) main.appendChild(endNav);
    main.appendChild(el("footer", "", "仅供个人学习使用 ｜ 数据保存在本机浏览器 localStorage"));
    refreshProgress();
  }

  function mGradeAll(cid) {
    var n = 0;
    document.querySelectorAll(".q").forEach(function (q) { if (typeof q._check === "function") { q._check(); n++; } });
    var ch = window.CHAPTERS[cid], host = document.getElementById("statsbox");
    if (ch && host) renderStats(cid, ch, host);
    alert("已判分：本次检查 " + n + " 道填空题。单选题/判断题为点选即时判分；多选题需选好后提交。可在左侧查看『学习统计』或『错题本』。");
  }

  /* ================= flashcards (auto-derived) ================= */
  function buildCards() {
    var cards = [];
    (window.MANIFEST || []).forEach(function (m) {
      var ch = window.CHAPTERS[m.id]; if (!ch) return;
      (ch.term || []).forEach(function (q) {
        var modName = (q.modI != null && ch.modules[q.modI]) ? ch.modules[q.modI].name : "";
        cards.push({
          id: "fc_term_" + q.id, ch: m.id, mod: (q.modI != null ? q.modI : null), modName: modName, tag: "名词解释", front: q.term,
          back: "<b>定义</b><div class=\"anspts\">" + fmtAns(q.def) + "</div>" + (q.kps ? '<div class="fc-kps">踩分点：' + fmtAns(q.kps) + "</div>" : ""),
          plain: q.def, blank: q.term
        });
      });
      (ch.appcards || []).forEach(function (c, i) {
        cards.push({
          id: "fc_app_" + m.id + "_" + i, ch: m.id, mod: c.mod, modName: c.modName || "应用综合",
          tag: "应用卡片", subjective: true, front: c.front,
          back: fmtAns(c.back) + (c.points ? '<div class="fc-kps">踩分点：' + fmtAns(c.points) + "</div>" : ""),
          plain: c.back, blank: ""
        });
      });
      ch.modules.forEach(function (mod) {
        mod.slides.forEach(function (s) {
          var kp0 = m.id + "_s" + mod.i + "_" + s.i;
          (s.cards || []).forEach(function (c, i) {
            var back = fmtAns(c.back);
            if (c.mnemonic) back += '<div class="fc-mn">💡 ' + esc(c.mnemonic) + "</div>";
            if (c.useImg && s.img) back += '<img class="fc-img" src="' + s.img + '" loading="lazy" alt="">';
            cards.push({ id: "fc_s_" + kp0 + "_" + i, ch: m.id, mod: mod.i, modName: mod.name, tag: "掌握卡片", front: c.front, back: back, plain: c.back, blank: c.blank || "", blank2: c.blank2 || "" });
          });
          if (!s.points && !s.fig) return;
          var kp = m.id + "_s" + mod.i + "_" + s.i, back = "";
          if (s.points && s.points.length) back += "<ul>" + s.points.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ul>";
          if (s.fig) back += '<div class="fc-fig">' + fmtAns(s.fig) + "</div>";
          cards.push({ id: "fc_kp_" + kp, ch: m.id, mod: mod.i, modName: mod.name, tag: "本页要点", front: s.title, back: back,
            plain: (s.points ? s.points.join("；") : "") + (s.fig ? " " + s.fig : ""), blank: "" });
        });
      });
    });
    (window.GLOSSARY || []).forEach(function (g, i) {
      cards.push({
        id: "fc_gloss_" + i, ch: g.ch, mod: null, modName: "", tag: "术语", front: g.t,
        back: (g.en ? "<b>" + esc(g.en) + "</b><br>" : "") + fmtAns(g.d),
        plain: g.d, blank: g.t
      });
    });
    return cards;
  }
  function cardMap() { var m = {}; buildCards().forEach(function (c) { m[c.id] = c; }); return m; }

  function renderFlashcards() {
    var ctl = document.getElementById("fcctl"), host = document.getElementById("fchost"), progEl = document.getElementById("fcprog");
    if (!host) return;
    var cards = buildCards();
    function renderProgress() {
      if (!progEl) return;
      var now = Date.now(), learned = 0, mastered = 0, due = 0, byTag = {};
      cards.forEach(function (c) {
        var s = srsGet(c.id);
        var t = byTag[c.tag] = byTag[c.tag] || { n: 0, learned: 0 };
        t.n++;
        if (s) {
          learned++; t.learned++;
          if ((s.reps || 0) >= 3) mastered++;
          if (s.due <= now) due++;
        }
      });
      var tags = Object.keys(byTag).map(function (t) {
        return '<span class="fcp-tag">' + esc(t) + " " + byTag[t].learned + "/" + byTag[t].n + "</span>";
      }).join("");
      progEl.innerHTML = '<div class="fcp"><span class="fcp-big">已学 ' + learned + "/" + cards.length + "</span>" +
        "<span>掌握 <b>" + mastered + "</b></span><span>待复习 <b>" + due + "</b></span>" +
        '<span class="fcp-tags">' + tags + "</span></div>";
    }
    var names = chNames();
    var chs = {}, tags = {};
    cards.forEach(function (c) { if (c.ch) chs[c.ch] = 1; tags[c.tag] = 1; });
    var curCh = "all", curTag = "all", curMod = "all", mode = "填空", dueOnly = false, wrongOnly = false, deck = [], pos = 0;
    try {
      var usp = new URLSearchParams(location.search);
      var qp = usp.get("ch"); if (qp && chs[qp]) curCh = qp;
      if (usp.get("due") === "1") dueOnly = true;
    } catch (e) { }
    ctl.innerHTML = "";
    var row1 = el("div", "fc-chips"), row2 = el("div", "fc-chips"), row3 = el("div", "fc-chips"), row0 = el("div", "fc-chips");
    var dueN = cards.filter(function (c) { var s = srsGet(c.id); return s && s.due <= Date.now(); }).length;
    var bDue = el("button", "fc-chip" + (dueOnly ? " on" : ""), "📅 今日卡片（" + dueN + " 张到期）");
    bDue.onclick = function () { dueOnly = !dueOnly; wrongOnly = false; curCh = "all"; curTag = "all"; curMod = "all"; sync(); build(); };
    row0.appendChild(bDue);
    var wrongN = cards.filter(function (c) { var a = fcAnsGet(c.id); return a && !a.lastOk; }).length;
    var bWrong = el("button", "fc-chip" + (wrongOnly ? " on" : ""), "❌ 重练错卡（" + wrongN + "）");
    bWrong.onclick = function () { wrongOnly = !wrongOnly; dueOnly = false; curCh = "all"; curTag = "all"; curMod = "all"; sync(); build(); };
    row0.appendChild(bWrong);
    function mk(label, val, group) {
      var b = el("button", "fc-chip", label); b.dataset.v = val;
      b.onclick = function () {
        dueOnly = false;
        if (group === "ch") curCh = val; else if (group === "tag") curTag = val; else mode = val;
        sync(); build();
      };
      return b;
    }
    row1.appendChild(mk("全部章节", "all", "ch"));
    Object.keys(chs).sort().forEach(function (c) { row1.appendChild(mk(names[c] || c, c, "ch")); });
    row2.appendChild(mk("全部类型", "all", "tag"));
    Object.keys(tags).forEach(function (t) { row2.appendChild(mk(t, t, "tag")); });
    [["背", "背"], ["填空", "填空"], ["写", "写"]].forEach(function (o) { row3.appendChild(mk("模式：" + o[0], o[1], "mode")); });
    ctl.appendChild(row0); ctl.appendChild(row1); ctl.appendChild(row2); ctl.appendChild(row3);
    // 分类学习：按章 / 主题（模块）
    var catsEl = document.getElementById("fccats");
    if (catsEl) {
      var cats = {};
      cards.forEach(function (c) {
        if (!c.ch) return;
        var cat = cats[c.ch] = cats[c.ch] || { name: names[c.ch] || c.ch, total: 0, mods: {} };
        cat.total++;
        if (c.mod != null) { var mm = cat.mods[c.mod] = cat.mods[c.mod] || { name: c.modName || ("模块" + c.mod), count: 0 }; mm.count++; }
      });
      var ch2 = '<div class="fc-catbox"><div class="fc-cathead">📂 分类学习（点「学这组」只练该章/该主题） ' +
        '<button class="fc-pdf" data-ch="">🖨 导出全部闪卡PDF</button></div>';
      Object.keys(cats).sort().forEach(function (cid) {
        var cat = cats[cid];
        ch2 += '<details class="fc-cat"><summary>' + esc(cat.name) + ' <span class="fc-cnt">' + cat.total + ' 张</span></summary>' +
          '<div class="fc-catrow"><button class="fc-go" data-ch="' + cid + '" data-mod="">学整章（' + cat.total + '）</button> ' +
          '<button class="fc-pdf" data-ch="' + cid + '">🖨 导出本章PDF</button></div>';
        Object.keys(cat.mods).sort(function (a, b) { return a - b; }).forEach(function (mi) {
          var mm = cat.mods[mi];
          ch2 += '<div class="fc-catrow"><button class="fc-go" data-ch="' + cid + '" data-mod="' + mi + '">' + esc(mm.name) + '（' + mm.count + '）</button></div>';
        });
        ch2 += "</details>";
      });
      ch2 += "</div>";
      catsEl.innerHTML = ch2;
      Array.prototype.forEach.call(catsEl.querySelectorAll(".fc-go"), function (b) {
        b.onclick = function () {
          curCh = b.dataset.ch; curMod = b.dataset.mod === "" ? "all" : b.dataset.mod; curTag = "all";
          sync(); build();
          host.scrollIntoView({ behavior: "smooth" });
        };
      });
      Array.prototype.forEach.call(catsEl.querySelectorAll(".fc-pdf"), function (b) {
        b.onclick = function () { if (b.dataset.ch) exportCardsPDF(b.dataset.ch); else exportAllCardsPDF(); };
      });
    }
    function sync() {
      bDue.classList.toggle("on", dueOnly);
      bWrong.classList.toggle("on", wrongOnly);
      Array.prototype.forEach.call(row1.children, function (b) { b.classList.toggle("on", !dueOnly && !wrongOnly && b.dataset.v === curCh); });
      Array.prototype.forEach.call(row2.children, function (b) { b.classList.toggle("on", !dueOnly && !wrongOnly && b.dataset.v === curTag); });
      Array.prototype.forEach.call(row3.children, function (b) { b.classList.toggle("on", b.dataset.v === mode); });
    }
    function build() {
      deck = cards.filter(function (c) {
        if (dueOnly) { var s = srsGet(c.id); if (!s || s.due > Date.now()) return false; }
        if (wrongOnly) { var a = fcAnsGet(c.id); if (!a || a.lastOk) return false; }
        return (curCh === "all" || c.ch === curCh) && (curTag === "all" || c.tag === curTag) &&
          (curMod === "all" || String(c.mod) === String(curMod));
      });
      for (var i = deck.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
      pos = 0; renderProgress(); show();
    }
    function rateRow(c) {
      var r = el("div", "fc-rate"); r.style.display = "none";
      [["不会", 0], ["模糊", 1], ["会", 2]].forEach(function (o, i) {
        var b = el("button", o[2], o[0]);
        b.onclick = function () {
          srsRate(c.id, o[1]);
          if (c.subjective) { var o2 = fcAnsAll(); if (o2[c.id]) { o2[c.id].lastOk = (o[1] >= 2); jset(PREFIX + "fcans", o2); } }
          renderProgress(); renderRecords(); pos++; show();
        };
        r.appendChild(b);
      });
      return r;
    }
    function show() {
      if (!deck.length) { host.innerHTML = '<p class="empty">没有符合条件的卡片。</p>'; return; }
      if (pos >= deck.length) {
        host.innerHTML = '<div class="fc-done">🎉 本组完成（共 ' + deck.length + ' 张）<div style="margin-top:10px"><button class="navbtn" style="width:auto" id="fcAgain">再来一组</button></div></div>';
        var b = document.getElementById("fcAgain"); if (b) b.onclick = build; return;
      }
      var c = deck[pos];
      var rec = fcAnsGet(c.id);
      var recLine = rec ? '<div class="fc-rec">📝 已答 ' + rec.n + " 次 · 正确 " + rec.okN + " 次" +
        (rec.last ? " ｜ 上次：" + esc(String(rec.last).slice(0, 24)) + (rec.lastOk ? " ✓" : " ✗") : "") + "</div>" : "";
      var head = '<div class="fc-progress">第 ' + (pos + 1) + " / " + deck.length + " 张 · " + esc(c.tag) + " · " + mode + "</div>" + recLine;
      if (mode === "背") {
        host.innerHTML = head + '<div class="fc-card" id="fcCard"><div class="fc-front">' + esc(c.front) + '</div>' +
          '<div class="fc-back" style="display:none">' + c.back + "</div></div>" +
          '<div class="fc-hint">点击卡片翻面</div>';
        var card = document.getElementById("fcCard");
        var rr = rateRow(c); host.appendChild(rr);
        card.onclick = function () {
          card.querySelector(".fc-back").style.display = "block";
          card.querySelector(".fc-front").style.display = "none";
          rr.style.display = "flex";
        };
      } else if (mode === "写") {
        if (c.subjective) {
          host.innerHTML = head + '<div class="fc-card"><div class="fc-front">' + esc(c.front) + '</div></div>' +
            '<div class="fc-input"><textarea class="fc-ta" placeholder="先自己写下答题要点（可选，自动保存）…"></textarea></div>' +
            '<div class="fc-input"><button class="fc-check">显示参考答案</button></div>' +
            '<div class="fc-back" style="display:none">' + c.back + "</div>";
          var rrS = rateRow(c); host.appendChild(rrS);
          var ta = host.querySelector(".fc-ta"), bkS = host.querySelector(".fc-back");
          var rec0 = fcAnsGet(c.id); if (rec0 && rec0.last) ta.value = rec0.last;
          host.querySelector(".fc-check").onclick = function () {
            fcAnsSave(c.id, "写", ta.value, null); renderRecords();
            bkS.style.display = "block"; rrS.style.display = "flex";
          };
        } else {
          host.innerHTML = head + '<div class="fc-card"><div class="fc-front">' + esc(c.front) + '</div></div>' +
            '<div class="fc-input"><input class="fc-ans" placeholder="输入你的答案…"><button class="fc-check">检查</button></div>' +
            '<div class="fc-back" style="display:none">' + c.back + "</div>";
          var rr2 = rateRow(c); host.appendChild(rr2);
          var inp = host.querySelector(".fc-ans"), bk = host.querySelector(".fc-back");
          var doCheck = function () {
            var ok = fuzzyMatch(c.plain || "", inp.value);
            inp.classList.remove("right", "wrong"); inp.classList.add(ok ? "right" : "wrong");
            fcAnsSave(c.id, "写", inp.value, ok); renderRecords();
            bk.style.display = "block"; rr2.style.display = "flex";
          };
          host.querySelector(".fc-check").onclick = doCheck;
          inp.addEventListener("keydown", function (e) { if (e.key === "Enter") doCheck(); });
        }
      } else {
        if (c.subjective) { mode = "写"; sync(); show(); return; }
        // 名词解释/术语：正向出题——题面=术语，答案=定义
        if ((c.tag === "名词解释" || c.tag === "术语") && c.front && c.plain) {
          host.innerHTML = head + '<div class="fc-card"><div class="fc-front">' + fmtAns(c.front) + '</div></div>' +
            '<div class="fc-input"><input class="fc-ans" placeholder="先写下定义要点（可选，自动保存）…"><button class="fc-check">显示参考答案</button></div>' +
            '<div class="fc-back" style="display:none">' + c.back + "</div>";
          var rrN = rateRow(c); host.appendChild(rrN);
          var inpN = host.querySelector(".fc-ans"), bkN = host.querySelector(".fc-back");
          var recN = fcAnsGet(c.id); if (recN && recN.last) inpN.value = recN.last;
          host.querySelector(".fc-check").onclick = function () {
            fcAnsSave(c.id, "填空", inpN.value, true); renderRecords();
            bkN.style.display = "block"; rrN.style.display = "flex";
          };
          return;
        }
        var cloze = c.plain || "", blank = c.blank || "", blank2 = c.blank2 || "", cardInner, answers = [], backOverride = "";
        if (blank && cloze.indexOf(blank) >= 0) {
          if (blank2 && blank2 !== blank && cloze.indexOf(blank2) >= 0) {
            cardInner = '<div class="fc-front">' + esc(c.front) + '</div><div class="fc-cloze">' +
              esc(cloze.replace(blank, "①______").replace(blank2, "②______")) + "</div>";
            answers = [blank, blank2];
          } else {
            cardInner = '<div class="fc-front">' + esc(c.front) + '</div><div class="fc-cloze">' + esc(cloze.replace(blank, "______")) + "</div>";
            answers = [blank];
          }
        } else { mode = "写"; sync(); show(); return; }
        var inputsHtml = answers.map(function (a, i) {
          var lbl = answers.length > 1 ? ("①②③".charAt(i) + " ") : "";
          return '<input class="fc-ans" placeholder="' + lbl + "填 " + a.length + ' 字">';
        }).join("");
        host.innerHTML = head + '<div class="fc-card">' + cardInner + "</div>" +
          '<div class="fc-input">' + inputsHtml + '<button class="fc-check">检查</button></div>' +
          '<div class="fc-back" style="display:none">' + (backOverride || c.back) + "</div>";
        var rr3 = rateRow(c); host.appendChild(rr3);
        var inps = host.querySelectorAll(".fc-ans"), bk3 = host.querySelector(".fc-back");
        var doCheck3 = function () {
          var allOk = true, joined = [];
          Array.prototype.forEach.call(inps, function (inp, i) {
            var ok = fuzzyMatch(answers[i], inp.value);
            inp.classList.remove("right", "wrong"); inp.classList.add(ok ? "right" : "wrong");
            joined.push(inp.value); if (!ok) allOk = false;
          });
          fcAnsSave(c.id, "填空", joined.join(" / "), allOk); renderRecords();
          bk3.style.display = "block"; rr3.style.display = "flex";
        };
        host.querySelector(".fc-check").onclick = doCheck3;
        Array.prototype.forEach.call(inps, function (inp) { inp.addEventListener("keydown", function (e) { if (e.key === "Enter") doCheck3(); }); });
      }
    }
    var recEl = document.getElementById("fcrec");
    function renderRecords() {
      if (!recEl) return;
      var ans = fcAnsAll();
      var answered = cards.filter(function (c) { return ans[c.id]; });
      if (!answered.length) {
        recEl.innerHTML = '<div class="fc-recb"><div class="fc-cathead">📊 作答记录</div>' +
          '<div class="fc-recsum">还没有作答记录。做几道「填空 / 写」后，这里会显示正确率与错卡。</div></div>';
        return;
      }
      var okN = answered.filter(function (c) { return ans[c.id].lastOk === true; }).length;
      var wrongCards = answered.filter(function (c) { return ans[c.id].lastOk === false; });
      var byCh = {};
      answered.forEach(function (c) { var a = ans[c.id]; var t = byCh[c.ch] = byCh[c.ch] || { n: 0, ok: 0 }; t.n++; if (a.lastOk) t.ok++; });
      var h = '<div class="fc-recb"><div class="fc-cathead">📊 作答记录</div>' +
        '<div class="fc-recsum">已答 <b>' + answered.length + "</b> 张 · 正确 <b>" + okN + "</b> · 错 <b>" + wrongCards.length +
        "</b>（正确率 " + Math.round(okN * 100 / answered.length) + "%）</div>" +
        '<div class="fc-recsum">' + Object.keys(byCh).sort().map(function (cid) { var t = byCh[cid]; return esc(names[cid] || cid) + " " + t.ok + "/" + t.n; }).join(" ｜ ") + "</div>";
      if (wrongCards.length) {
        h += '<details class="fc-cat"><summary>错卡 ' + wrongCards.length + ' 张（点上方「重练错卡」专练）</summary><ul class="fc-wlist">' +
          wrongCards.slice(0, 60).map(function (c) { return "<li>" + esc(c.front) + ' <span class="fc-recans">你答：' + esc(String(ans[c.id].last).slice(0, 20)) + "</span></li>"; }).join("") +
          "</ul></details>";
      }
      h += "</div>";
      recEl.innerHTML = h;
    }
    renderRecords();
    sync(); build();
  }

  /* ================= mock exam ================= */

  /* ================= diagnostic ================= */
  function diagPool(cid) {
    var ch = window.CHAPTERS[cid]; if (!ch) return [];
    var out = [];
    ["mcq", "judge", "fill"].forEach(function (kind) {
      (ch[kind] || []).forEach(function (q) { if (q.kpId) out.push({ cid: cid, kind: kind, q: q }); });
    });
    return out;
  }
  function diagPick(cid) {
    var pool = diagPool(cid), by = {}, picked = [];
    pool.forEach(function (it) { (by[it.q.kpId] = by[it.q.kpId] || []).push(it); });
    var keys = Object.keys(by);
    for (var round = 0; round < 6 && picked.length < 15; round++) {
      keys.forEach(function (k) {
        if (picked.length < 15 && by[k][round]) picked.push(by[k][round]);
      });
    }
    return picked;
  }
  function diagCorrect(it) {
    var q = it.q, r;
    if (it.kind === "mcq") { r = mcqStore(it.cid)[q.id]; return !!(r && r.last === String(q.a)); }
    if (it.kind === "judge") { r = judgeStore(it.cid)[q.id]; return !!(r && r.last === String(q.a)); }
    r = fillStore(it.cid)[q.id]; return !!(r && fuzzyMatch(q.a, r.last));
  }
  function diagSlide(cid, kpId) {
    var ch = window.CHAPTERS[cid]; if (!ch) return null;
    var m = /_s0_(\d+)$/.exec(kpId || "" );
    if (!m) return null;
    return ch.modules[0].slides[parseInt(m[1], 10)] || null;
  }
  function renderDiag() {
    var ctl = document.getElementById("diagctl"), host = document.getElementById("diaghost"), res = document.getElementById("diagresult");
    if (!ctl || !host) return;
    var names = chNames();
    var ids = ["bc01", "bc02", "bc03", "bc04", "bc05", "bc06", "bc07", "bc08", "bc09", "bc10"];
    var want = "";
    try { want = new URLSearchParams(location.search).get("ch") || ""; } catch (e) { }
    if (ids.indexOf(want) < 0) want = "bc02";
    ctl.innerHTML = '<div class="ex-row"><b>章节：</b><select id="dch">' + ids.map(function (id) {
      return '<option value="' + id + '"' + (id === want ? " selected" : "") + '>' + esc(names[id] || id) + '</option>';
    }).join("") + '</select><button id="dstart" class="navbtn" style="width:auto;margin:0 0 0 8px">开始诊断</button></div>' +
      '<p class="hint">15 道客观题，覆盖本章主要知识点；未作答按薄弱处理。诊断后给出薄弱点和对应页面。</p>';
    var current = [];
    function start() {
      var cid = document.getElementById("dch").value;
      current = diagPick(cid);
      host.innerHTML = ""; res.innerHTML = "";
      if (!current.length) { host.innerHTML = "<p>该章还没有足够的客观题。</p>"; return; }
      var intro = el("div", "statsbox");
      intro.innerHTML = "<b>诊断中：</b>" + current.length + " 题。先独立作答，最后点“提交诊断”。";
      host.appendChild(intro);
      current.forEach(function (it, i) {
        var wrap = el("div", "ex-item");
        wrap.appendChild(el("div", "ex-num", "第 " + (i + 1) + " 题 · " + esc(names[it.cid] || it.cid)));
        var box;
        if (it.kind === "mcq") box = renderMCQ(it.cid, it.q, i + 1);
        else if (it.kind === "judge") box = renderJudge(it.cid, it.q, i + 1);
        else box = renderFill(it.cid, it.q, i + 1);
        wrap.appendChild(box); host.appendChild(wrap);
      });
      var bar = el("div", "ex-bar");
      var b = el("button", "navbtn", "📋 提交诊断");
      b.onclick = function () { submit(); };
      bar.appendChild(b); host.appendChild(bar);
    }
    function submit() {
      var cid = document.getElementById("dch").value, ch = window.CHAPTERS[cid];
      var ok = 0, weak = {};
      current.forEach(function (it) {
        if (diagCorrect(it)) ok++;
        else weak[it.q.kpId] = (weak[it.q.kpId] || 0) + 1;
      });
      var rows = Object.keys(weak).map(function (kp) {
        var s = diagSlide(cid, kp), meta = (ch.kpMap && ch.kpMap[kp]) || {};
        var label = meta.label || (s ? s.title : kp);
        var idx = s ? s.i : (meta.slide != null ? meta.slide : 0);
        return { kp: kp, label: label, slide: idx, n: weak[kp] };
      }).sort(function (a, b) { return b.n - a.n; });
      var rate = Math.round(ok * 100 / (current.length || 1));
      var html = '<div class="statsbox"><h3 style="margin:0">🩺 诊断结果</h3>' +
        '<p>正确：<b>' + ok + " / " + current.length + '</b>（' + rate + '%）</p>' +
        (rows.length ? '<p>薄弱点按错误数排序：</p><ol>' + rows.map(function (r) {
          return '<li><b>' + esc(r.label) + '</b>（错 ' + r.n + '）｜<a href="' + cid + '.html#s_' + cid + '_s0_' + r.slide + '">看讲解</a>｜' +
            '<a href="ppt.html?ch=' + cid + '&slide=' + (r.slide + 1) + '&back=' + cid + '">PPT定位</a>｜' +
            '<a href="exercises.html?ch=' + cid + '">做题</a></li>';
        }).join("") + "</ol>" : "<p>全部正确，本章状态很好。</p>") +
        '<p class="hint">建议顺序：先看薄弱点对应页 → 做该页自测 → 再做本章章测。24 小时后再复测。</p>' +
        '<button id="dagain" class="navbtn" style="width:auto">重新诊断</button></div>';
      res.innerHTML = html;
      var again = document.getElementById("dagain");
      if (again) again.onclick = function () { res.innerHTML = ""; start(); };
      res.scrollIntoView({ behavior: "smooth" });
    }
    document.getElementById("dstart").onclick = start;
    start();
  }

  function renderExam() {
    var ctl = document.getElementById("examctl"), host = document.getElementById("examhost");
    var timerEl = document.getElementById("examtimer");
    if (!ctl || !host) return;
    var names = chNames();
    var types = [["mcq", "选择题"], ["judge", "判断题"], ["fill", "填空题"], ["short", "简答题"], ["calc", "论述/推导"], ["term", "名词解释"]];
    var pool = [];
    (window.MANIFEST || []).forEach(function (m) {
      var ch = window.CHAPTERS[m.id]; if (!ch) return;
      types.forEach(function (t) { (ch[t[0]] || []).forEach(function (q) { pool.push({ cid: m.id, kind: t[0], q: q }); }); });
    });
    var wantCh = "";
    try { wantCh = new URLSearchParams(window.location.search).get("ch") || ""; } catch (e) { }
    ctl.innerHTML =
      '<div class="ex-row"><b>章节：</b>' + (window.MANIFEST || []).map(function (m) {
        return '<label class="ex-lb"><input type="checkbox" class="ex-ch" value="' + m.id + '"' + ((!wantCh || m.id === wantCh) ? " checked" : "") + '> ' + esc(names[m.id] || m.id) + "</label>";
      }).join("") + "</div>" + (wantCh ? '<div class="hint">已按章节预选：' + esc(names[wantCh] || wantCh) + "（可自行调整）</div>" : "") +
      '<div class="ex-row"><b>题型：</b>' + types.map(function (t) {
        return '<label class="ex-lb"><input type="checkbox" class="ex-ty" value="' + t[0] + '" checked> ' + t[1] + "</label>";
      }).join("") + "</div>" +
      '<div class="ex-row"><b>题量：</b><select id="exCount"><option>10</option><option selected>20</option><option>30</option><option>50</option></select>' +
      '<b>时间：</b><select id="exMin"><option value="15">15 分钟</option><option value="30" selected>30 分钟</option><option value="60">60 分钟</option><option value="120">120 分钟</option></select>' +
      '<button id="exFull" class="navbtn" style="width:auto;margin:0;background:#c0392b;border-color:#c0392b">📄 期末综合卷（全章）</button>' +
      '<button id="exStart" class="navbtn" style="width:auto;margin:0">开始测验</button></div>';
    var timer = null, remain = 0, current = [];
    function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
    function fmt(s) { var m = Math.floor(s / 60), x = s % 60; return (m < 10 ? "0" : "") + m + ":" + (x < 10 ? "0" : "") + x; }
    function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    function start(plan) {
      var chs = Array.prototype.map.call(ctl.querySelectorAll(".ex-ch:checked"), function (x) { return x.value; });
      var tys = Array.prototype.map.call(ctl.querySelectorAll(".ex-ty:checked"), function (x) { return x.value; });
      if (!plan && (!chs.length || !tys.length)) { alert("请至少选择一个章节和一个题型。"); return; }
      var n = parseInt(document.getElementById("exCount").value, 10);
      var mins = parseInt(document.getElementById("exMin").value, 10);
      var cand = pool.filter(function (it) {
        return (plan || chs.indexOf(it.cid) >= 0) && (plan || tys.indexOf(it.kind) >= 0);
      });
      if (plan) {
        mins = plan.minutes || mins; current = [];
        Object.keys(plan.counts).forEach(function (k) {
          current = current.concat(shuffle(cand.filter(function (it) { return it.kind === k; })).slice(0, plan.counts[k]));
        });
      } else {
        shuffle(cand); current = cand.slice(0, n);
      }
      host.innerHTML = "";
      current.forEach(function (it, i) {
        var wrap = el("div", "ex-item");
        wrap.appendChild(el("div", "ex-num", "第 " + (i + 1) + " 题 · " + esc(names[it.cid] || it.cid)));
        var c;
        if (it.kind === "mcq") c = renderMCQ(it.cid, it.q, i + 1);
        else if (it.kind === "judge") c = renderJudge(it.cid, it.q, i + 1);
        else if (it.kind === "fill") c = renderFill(it.cid, it.q, i + 1);
        else c = renderSelf(it.cid, it.q, i + 1, it.kind);
        wrap.appendChild(c); host.appendChild(wrap);
      });
      remain = mins * 60;
      if (timerEl) { timerEl.style.display = "block"; timerEl.textContent = "⏱ 剩余 " + fmt(remain); }
      stopTimer();
      timer = setInterval(function () {
        remain--; if (timerEl) timerEl.textContent = "⏱ 剩余 " + fmt(remain);
        if (remain <= 0) { stopTimer(); submit(true); }
      }, 1000);
      var bar = el("div", "ex-bar"); var bs = el("button", "navbtn", "📋 交卷判分");
      bs.onclick = function () { stopTimer(); submit(false); }; bar.appendChild(bs); host.appendChild(bar);
    }
    function isCorrect(it) {
      var cid = it.cid, q = it.q, r;
      if (it.kind === "mcq") { r = mcqStore(cid)[q.id]; return r && r.last === String(q.a); }
      if (it.kind === "judge") { r = judgeStore(cid)[q.id]; return r && r.last === String(q.a); }
      if (it.kind === "fill") { r = fillStore(cid)[q.id]; return r && fuzzyMatch(q.a, r.last); }
      r = selfStore(cid)[q.id]; return r && r.state === "ok";
    }
    function submit(auto) {
      stopTimer();
      if (timerEl) timerEl.textContent = "⏱ 已交卷";
      var ok = 0, weak = {};
      current.forEach(function (it) { if (isCorrect(it)) ok++; else if (it.q.kpId || it.q.kp) weak[it.q.kpId || it.q.kp] = (weak[it.q.kpId || it.q.kp] || 0) + 1; });
      var total = current.length || 1;
      var h = '<div class="statsbox"><h3 style="margin:0">📊 成绩</h3>' +
        "<p>得分（客观自动 + 主观自评）：<b>" + ok + " / " + current.length + "</b>（" + Math.round(ok * 100 / total) + "%）" + (auto ? " · 时间到自动交卷" : "") + "</p>" +
        (Object.keys(weak).length ? "<p>待加强知识点 " + Object.keys(weak).length + " 个，去「今日复习」巩固。</p>" : "<p>全部正确，很好！</p>") +
        '<p><a class="navbtn" style="display:inline-block;width:auto;text-decoration:none" href="review.html">🔁 去复习</a></p></div>';
      var res = el("div", "ex-result", h); host.appendChild(res);
      res.scrollIntoView({ behavior: "smooth" });
    }
    document.getElementById("exStart").onclick = function () { start(); };
    document.getElementById("exFull").onclick = function () {
      start({ minutes: 120, counts: { mcq: 16, judge: 5, fill: 5, short: 8, calc: 2, term: 6 } });
    };
  }

  /* ================= review page (spaced repetition) ================= */
  function kpIndex() {
    var kp = {}, q = {}, titles = {};
    (window.MANIFEST || []).forEach(function (m) {
      var ch = window.CHAPTERS[m.id]; if (!ch) return;
      titles[m.id] = m.title;
      ch.modules.forEach(function (mod) {
        mod.slides.forEach(function (s) { kp[m.id + "_s" + mod.i + "_" + s.i] = { cid: m.id, slide: s }; });
      });
      ["mcq", "judge", "fill", "short", "calc", "term"].forEach(function (kind) {
        (ch[kind] || []).forEach(function (x) { q[x.id] = { cid: m.id, kind: kind, q: x }; });
      });
    });
    return { kp: kp, q: q, titles: titles };
  }
  function kindName(k) { return { mcq: "选择题", judge: "判断题", fill: "填空题", short: "简答题", calc: "论述/推导", term: "名词解释" }[k] || k; }
  function answerHtml(info) {
    var q = info.q, k = info.kind, a = "";
    if (k === "mcq") {
      a = String(q.a);
      for (var i = 0; i < (q.o || []).length; i++) { if (String(q.o[i]).trim().charAt(0) === String(q.a).trim()) { a = q.o[i]; break; } }
    } else if (k === "term") a = q.def || "";
    else a = q.a != null ? q.a : "";
    var h = '<div>答案：<div class="anspts">' + fmtAns(a) + "</div></div>";
    if (q.e) h += '<div class="rev-exp">' + fmtAns(q.e) + "</div>";
    if (q.kps) h += '<div class="rev-kps">踩分点：' + fmtAns(q.kps) + "</div>";
    return h;
  }
  function renderReview() {
    var host = document.getElementById("reviewhost"), dueEl = document.getElementById("duecount");
    if (!host) return;
    var idx = kpIndex();
    var cmap = cardMap();
    function cardCard(id, c) {
      var box = el("div", "rev-card");
      box.innerHTML = '<div class="rev-meta">' + esc(idx.titles[c.ch] || c.ch || "") + " · " + esc(c.tag) + "</div>" +
        '<div class="rev-title">' + esc(c.front) + "</div>";
      var body = el("div", "rev-ans"); body.style.display = "none"; body.innerHTML = c.back;
      var rv = el("button", "rev-reveal", "显示答案"); rv.setAttribute("data-open", "显示答案");
      rv.onclick = toggle(rv, body);
      box.appendChild(rv); box.appendChild(body); box.appendChild(rateRow(id));
      return box;
    }
    function toggle(btn, box) {
      return function () {
        var open = box.style.display !== "none";
        box.style.display = open ? "none" : "block";
        btn.textContent = open ? btn.getAttribute("data-open") : "收起";
      };
    }
    function rateRow(id) {
      var row = el("div", "rev-rate");
      row.appendChild(el("span", "rev-ratelbl", "记住程度："));
      [["不会", 0, "no"], ["模糊", 1, "mid"], ["会", 2, "ok"]].forEach(function (o) {
        var b = el("button", o[2], o[0]);
        b.onclick = function () { srsRate(id, o[1]); render(); };
        row.appendChild(b);
      });
      return row;
    }
    function kpCard(id, info) {
      var s = info.slide, c = el("div", "rev-card");
      c.innerHTML = '<div class="rev-meta">' + esc(idx.titles[info.cid] || info.cid) + " · " + esc(s.sec || "") + "</div>" +
        '<div class="rev-title">' + esc(s.title) + "</div>" +
        '<div class="rev-hint">先在心里回忆这一页讲了什么，再展开核对。</div>';
      var body = el("div", "rev-body"); body.style.display = "none";
      body.innerHTML = '<div class="notes">' + esc(s.notes) + "</div>" +
        (s.points && s.points.length ? '<div class="points"><div class="pt-h">📌 本页要点</div><ul>' + s.points.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ul></div>" : "") +
        (s.fig ? '<div class="fignote"><div class="fn-h">🔍 图注解读</div><p>' + esc(s.fig).replace(/\n/g, "<br>") + "</p></div>" : "");
      var rv = el("button", "rev-reveal", "展开讲解"); rv.setAttribute("data-open", "展开讲解");
      rv.onclick = toggle(rv, body);
      c.appendChild(rv); c.appendChild(body); c.appendChild(rateRow(id));
      return c;
    }
    function qCard(id, info) {
      var q = info.q, c = el("div", "rev-card");
      c.innerHTML = '<div class="rev-meta">' + esc(idx.titles[info.cid] || info.cid) + " · " + esc(kindName(info.kind)) + "</div>" +
        '<div class="rev-title">' + esc(cleanOCR(q.q || q.term || "")) + "</div>";
      if (info.kind === "mcq" && q.o) {
        var opts = el("div", "rev-opts");
        q.o.forEach(function (o, i) {
          var b = el("button", "rev-opt", esc(cleanOCR(o)));
          b.onclick = function () {
            var cl = function (s) { return String(s).trim().charAt(0); };
            Array.prototype.forEach.call(opts.children, function (x) { if (cl(x.textContent) === String(q.a).trim()) x.classList.add("right"); });
            if (cl(o) !== String(q.a).trim()) b.classList.add("wrong");
            ans.style.display = "block";
          };
          opts.appendChild(b);
        });
        c.appendChild(opts);
      }
      var ans = el("div", "rev-ans"); ans.style.display = "none"; ans.innerHTML = answerHtml(info);
      var rv = el("button", "rev-reveal", "显示答案"); rv.setAttribute("data-open", "显示答案");
      rv.onclick = toggle(rv, ans);
      c.appendChild(rv); c.appendChild(ans); c.appendChild(rateRow(id));
      return c;
    }
    function render() {
      var due = srsDue().filter(function (id) { return idx.kp[id] || idx.q[id] || cmap[id]; });
      var conf = Object.keys(confusedAll()).filter(function (kp) { return idx.kp[kp]; });
      var confSet = {}; conf.forEach(function (k) { confSet[k] = 1; });
      due = conf.concat(due.filter(function (id) { return !confSet[id]; }));
      if (dueEl) dueEl.textContent = due.length;
      host.innerHTML = "";
      if (!due.length) {
        host.innerHTML = '<p class="empty">今天没有待复习的内容。去各章学习，标记已读、做题或翻卡片后会自动安排复习。</p>';
        return;
      }
      due.forEach(function (id) {
        host.appendChild(idx.kp[id] ? kpCard(id, idx.kp[id]) : idx.q[id] ? qCard(id, idx.q[id]) : cardCard(id, cmap[id]));
      });
    }
    render();
  }

  function renderDashboard() {
    var host = document.getElementById("dashbody"); if (!host) return;
    var due = srsDue().length, task = taskState(), streak = streakCount();
    var confN = Object.keys(confusedAll()).length;
    var fcDue = buildCards().filter(function (c) { var s = srsGet(c.id); return s && s.due <= Date.now(); }).length;
    var total = 0, mastered = 0;
    (window.MANIFEST || []).forEach(function (m) {
      var ch = window.CHAPTERS[m.id]; if (!ch) return;
      ch.modules.forEach(function (mod) {
        mod.slides.forEach(function (s) {
          total++;
          if (kpMastery(m.id + "_s" + mod.i + "_" + s.i) >= 0.6) mastered++;
        });
      });
    });
    host.innerHTML = '<div class="dash">' +
      '<div class="dcell"><a href="review.html"><b>' + due + '</b><span>待复习</span></a></div>' +
      '<div class="dcell"><a href="flashcards.html?due=1"><b>' + fcDue + '</b><span>闪卡到期</span></a></div>' +
      '<div class="dcell"><a href="flashcards.html"><b>' + streak + '</b><span>连续打卡（天）</span></a></div>' +
      '<div class="dcell"><b>' + (task.read || 0) + '</b><span>今日已读</span></div>' +
      '<div class="dcell"><b>' + (task.practice || 0) + '</b><span>今日练习</span></div>' +
      '<div class="dcell"><a href="review.html"><b>' + confN + '</b><span>待问/不懂</span></a></div>' +
      '<div class="dcell"><b>' + mastered + "/" + total + '</b><span>已掌握知识点</span></div>' +
      '</div>';
  }

  /* ---------- 学习计划 / 提醒 ---------- */
  function planGet() { return jget(PREFIX + "plan", { exam: "2027-12-20", read: 3, cards: 30, qs: 10 }); }
  function renderPlan() {
    var host = document.getElementById("planbody"); if (!host) return;
    var p = planGet(), task = taskState();
    var days = Math.max(0, Math.ceil((new Date(p.exam + "T00:00:00") - new Date()) / 86400000));
    host.innerHTML =
      '<div class="planrow">考试日期 <input type="date" id="planExam" value="' + p.exam + '"> ' +
      '<span class="hint">距考试 <b>' + days + '</b> 天</span></div>' +
      '<div class="planrow">每日目标：读 <input type="number" id="planRead" min="0" value="' + p.read + '" class="pnum"> 页 · ' +
      '卡片 <input type="number" id="planCards" min="0" value="' + p.cards + '" class="pnum"> 张 · ' +
      '题 <input type="number" id="planQs" min="0" value="' + p.qs + '" class="pnum"> 道</div>' +
      '<div class="planrow hint">今日进度：已读 <b>' + (task.read || 0) + "/" + p.read + '</b> · 练习 <b>' + (task.practice || 0) + "</b> · 复习 <b>" + (task.review || 0) + "</b></div>" +
      '<div class="planrow"><button class="navbtn" style="width:auto;margin:0" id="planRemind">🔔 每日提醒</button> <span id="planRemindMsg" class="hint"></span></div>';
    function save() {
      var q = planGet();
      q.exam = document.getElementById("planExam").value || q.exam;
      q.read = +document.getElementById("planRead").value || 0;
      q.cards = +document.getElementById("planCards").value || 0;
      q.qs = +document.getElementById("planQs").value || 0;
      jset(PREFIX + "plan", q); renderPlan();
    }
    ["planExam", "planRead", "planCards", "planQs"].forEach(function (id) { document.getElementById(id).onchange = save; });
    document.getElementById("planRemind").onclick = setupReminder;
    var rm = jget(PREFIX + "remind", null);
    if (rm && rm.on) document.getElementById("planRemindMsg").textContent = "已开启：" + rm.time + "（页面打开时提醒）";
  }
  function setupReminder() {
    var msg = document.getElementById("planRemindMsg");
    if (!("Notification" in window)) { msg.textContent = "此浏览器不支持通知"; return; }
    Notification.requestPermission().then(function (perm) {
      if (perm === "granted") {
        var t = window.prompt("每天几点提醒？（24 小时制，如 20:00）", "20:00") || "20:00";
        jset(PREFIX + "remind", { on: true, time: t, last: "" });
        msg.textContent = "已开启：" + t + "（需保持页面打开）";
      } else { msg.textContent = "未授权通知"; }
    });
  }
  function maybeRemind() {
    var rm = jget(PREFIX + "remind", null);
    if (!rm || !rm.on || !("Notification" in window) || Notification.permission !== "granted") return;
    var now = new Date(), hm = ("0" + now.getHours()).slice(-2) + ":" + ("0" + now.getMinutes()).slice(-2), today = todayStr();
    if (hm >= rm.time && rm.last !== today) {
      rm.last = today; jset(PREFIX + "remind", rm);
      try { new Notification("生物化学 · 今日复习", { body: "该复习啦：打开网站完成今日任务。" }); } catch (e) { }
    }
  }

  /* ================= 历年真题页 ================= */
  function renderZhenti() {
    var ctl = document.getElementById("ztctl"), host = document.getElementById("zthost"), cnt = document.getElementById("ztcount");
    if (!host) return;
    var Z = window.ZHENTI || {};
    var names = window.ZTNAMES || {};
    var srcEl = document.getElementById("ztsource"); if (srcEl && window.ZTSOURCE) srcEl.textContent = window.ZTSOURCE;
    var cur = "all", q = "", curKind = "all";
    try { var qp = new URLSearchParams(location.search).get("ch"); if (qp && Z[qp]) cur = qp; } catch (e) { }
    ctl.innerHTML = '<div class="fc-chips" id="ztkinds"></div><div class="fc-chips" id="ztchips" style="margin-top:4px"></div>' +
      '<input id="ztsearch" class="ans" placeholder="搜索题干 / 答案…" style="margin-top:6px">' +
      '<button class="navbtn" style="width:auto;margin-top:8px" id="ztQuiz">🎯 真题自测（随机 20 题）</button>';
    var chips = document.getElementById("ztchips");
    function chip(label, val) {
      var b = el("button", "fc-chip" + (val === cur ? " on" : ""), label); b.dataset.v = val;
      b.onclick = function () { cur = val; syncChips(); render(); };
      chips.appendChild(b);
    }
    chip("全部（" + Object.keys(Z).length + "章）", "all");
    Object.keys(Z).sort(function (a, b) { return a - b; }).forEach(function (cid) { chip(esc(names[cid] || ("第" + cid + "章")), cid); });
    function syncChips() { Array.prototype.forEach.call(chips.children, function (b) { b.classList.toggle("on", b.dataset.v === cur); }); }
    // 题型（课后习题 / 名校考研真题）筛选
    var kEl = document.getElementById("ztkinds");
    var KINDS = [["all", "全部题型"], ["考研", "🎓 名校考研真题"], ["课后", "📘 课后习题"]];
    function kindChip() {
      kEl.innerHTML = "";
      KINDS.forEach(function (k) {
        var n = 0;
        Object.keys(Z).forEach(function (cid) { Z[cid].forEach(function (x) { if (k[0] === "all" || x.kind === k[0]) n++; }); });
        var b = el("button", "fc-chip" + (curKind === k[0] ? " on" : ""), k[1] + "（" + n + "）");
        b.onclick = function () { curKind = k[0]; kindChip(); render(); };
        kEl.appendChild(b);
      });
    }
    function kindOk(x) { return curKind === "all" || x.kind === curKind; }
    var search = document.getElementById("ztsearch");
    search.oninput = function () { q = (search.value || "").trim().toLowerCase(); render(); };
    function render() {
      var html = "", total = 0;
      Object.keys(Z).sort().forEach(function (cid) {
        if (cur !== "all" && cid !== cur) return;
        var arr = Z[cid].filter(function (x) { return kindOk(x) && (!q || (x.q + " " + x.a).toLowerCase().indexOf(q) >= 0); });
        if (!arr.length) return;
        html += "<h2>" + esc(names[cid] || ("第" + cid + "章")) + "（" + arr.length + "）</h2>";
        arr.forEach(function (x, i) {
          total++;
          html += '<div class="zt"><div class="zt-q"><b>' + (i + 1) + ".</b> " + (x.kind === "考研" ? '<span class="zt-kind">🎓考研</span>' : '<span class="zt-kind hk">📘课后</span>') + fmtAns(x.q) + "</div>" +
            (x.src ? '<div class="zt-src">📌 ' + esc(x.src) + "</div>" : "") +
            (x.a ? '<details class="sol"><summary>答案</summary><div class="ansbox">' + fmtAns(x.a) + "</div></details>" : "") +
            "</div>";
        });
      });
      host.innerHTML = html || '<p class="empty">没有匹配的真题。</p>';
      if (cnt) cnt.textContent = total;
    }
    function startQuiz() {
      var pool = [];
      Object.keys(Z).forEach(function (cid) {
        if (cur !== "all" && cid !== cur) return;
        Z[cid].forEach(function (x) { if (x.q && kindOk(x)) pool.push({ cid: cid, x: x }); });
      });
      for (var i = pool.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
      pool = pool.slice(0, 20);
      var pos = 0, okN = 0;
      function draw() {
        if (!pool.length) { host.innerHTML = '<p class="empty">该范围没有真题。</p>'; return; }
        if (pos >= pool.length) {
          host.innerHTML = '<div class="statsbox"><h3 style="margin:0">🎯 真题自测完成</h3><p>共 ' + pool.length + " 题，自评掌握 <b>" + okN + "</b> 题。</p>" +
            '<button class="navbtn" style="width:auto" id="ztBack">返回真题列表</button></div>';
          document.getElementById("ztBack").onclick = function () { render(); };
          return;
        }
        var it = pool[pos];
        host.innerHTML = '<div class="fc-progress">第 ' + (pos + 1) + " / " + pool.length + " 题 · " + esc(names[it.cid] || it.cid) + "</div>" +
          '<div class="zt"><div class="zt-q">' + fmtAns(it.x.q) + "</div>" +
          (it.x.src ? '<div class="zt-src">📌 ' + esc(it.x.src) + "</div>" : "") +
          '<div class="zt-a" style="display:none;margin-top:6px"><b>答案：</b><div class="anspts">' + (it.x.a ? fmtAns(it.x.a) : "（原书未给出，见教材）") + "</div></div>" +
          '<div style="margin-top:8px"><button class="fc-check" id="ztReveal">显示答案</button></div>' +
          '<div class="fc-rate" style="display:none;margin-top:8px"><button class="no">不会</button><button class="mid">模糊</button><button class="ok">会</button></div></div>';
        document.getElementById("ztReveal").onclick = function () {
          host.querySelector(".zt-a").style.display = "block";
          host.querySelector(".fc-rate").style.display = "flex";
          this.style.display = "none";
        };
        var rate = host.querySelector(".fc-rate");
        [["不会", 0], ["模糊", 1], ["会", 2]].forEach(function (o, i) {
          rate.children[i].onclick = function () { if (o[1] >= 2) okN++; pos++; draw(); };
        });
      }
      draw();
    }
    document.getElementById("ztQuiz").onclick = startQuiz;
    kindChip();
    render();
  }

  /* ================= textbook cross-reference page ================= */
  function renderTextbook() {
    var host = document.getElementById("tbhost"); if (!host) return;
    var T = window.TEXTBOOK; if (!T) { host.innerHTML = '<p class="empty">数据未加载。</p>'; return; }
    var html = '<p class="hint">' + esc(T.source) + " ｜ " + esc(T.note) + "</p>";
    if (T.studyEstimate) {
      var se = T.studyEstimate;
      html += '<div class="study-estimate" id="study-estimate"><h2>⏱️ bc01–bc14 学习时间评估</h2>' +
        '<p>' + esc(se.intro) + '</p>' +
        '<div class="se-targets">' + (se.targets || []).map(function (x) {
          return '<div class="se-card"><div class="se-goal">' + esc(x.goal) + '</div><div class="se-hours">' + esc(x.hours) + '</div></div>';
        }).join('') + '</div>' +
        '<div class="se-cols"><div><h3>按每天学习时间</h3><ul>' + (se.schedule || []).map(function (x) {
          return '<li><b>' + esc(x.daily) + '</b>：' + esc(x.time) + '</li>';
        }).join('') + '</ul></div><div><h3>时间分配（以120小时为例）</h3><ul>' + (se.allocation || []).map(function (x) {
          return '<li>' + esc(x) + '</li>';
        }).join('') + '</ul></div></div>' +
        '<p><b>较难章节：</b>' + (se.hard || []).map(esc).join('、') + '</p>' +
        '<div class="se-conclusion">' + esc(se.conclusion) + '</div></div>';
    }
    if (T.dong) {
      html += '<div class="tb-dong"><h2 style="font-size:20px;color:#1f5c8b;margin:18px 0 6px">📘 董晓燕《生物化学》第4版覆盖对照</h2>' +
        '<p class="hint">' + esc(T.dong.source) + " ｜ " + esc(T.dong.note) + "</p>" +
        '<div class="tb-coverage"><b>覆盖范围：</b>' + esc(T.dong.coverage) + '</div>' +
        '<table class="tbl"><thead><tr><th>bc 章节</th><th>董晓燕对应章节</th><th>覆盖</th><th>说明</th><th>学习</th></tr></thead><tbody>';
      (T.dong.chapters || []).forEach(function (r) {
        html += '<tr><td><b>' + esc(r.title) + '</b></td><td>' + esc(r.dong) + '</td><td>' + esc(r.cover) + '</td><td>' + esc(r.note) + '</td>' +
          '<td><a href="' + esc(r.bc) + '.html">去学习 →</a></td></tr>';
      });
      html += '</tbody></table>';
      if (T.dong.gaps && T.dong.gaps.length) {
        html += '<div class="tb-gaps">⚠️ bc01–bc14 尚未覆盖的董晓燕章节：<ul>' +
          T.dong.gaps.map(function (g) { return "<li>" + esc(g) + "</li>"; }).join("") + '</ul></div>';
      }
      if (T.dong.legacy && T.dong.legacy.length) {
        html += '<h3 style="font-size:17px;color:#7a2a24;margin:20px 0 6px">旧版老师 PPT · 代谢与分子</h3>' +
          '<p class="hint">这些是旧版代谢/分子模块，对应董晓燕第八章至第十二章。</p>' +
          '<table class="tbl"><thead><tr><th>旧版 PPT 模块</th><th>董晓燕对应章节</th><th>覆盖</th><th>说明</th><th>学习</th></tr></thead><tbody>';
        T.dong.legacy.forEach(function (r) {
          html += '<tr><td><b>' + esc(r.title) + '</b></td><td>' + esc(r.dong) + '</td><td>' + esc(r.cover) + '</td><td>' + esc(r.note) + '</td>' +
            '<td><a href="' + esc(r.web) + '.html">去学习 →</a></td></tr>';
        });
        html += '</tbody></table>';
        if (T.dong.legacyGaps && T.dong.legacyGaps.length) {
          html += '<div class="tb-gaps">⚠️ 旧版 PPT 仍未覆盖：<ul>' +
            T.dong.legacyGaps.map(function (g) { return "<li>" + esc(g) + "</li>"; }).join("") + '</ul></div>';
        }
      }
      html += '</div><hr style="border:0;border-top:1px solid var(--line);margin:24px 0">';
    }
    (T.chapters || []).forEach(function (ch) {
      html += '<div class="tb-chapter"><h3>' + esc(ch.title) + "</h3>" +
        '<table class="tbl"><thead><tr><th>教材章节（第4版）</th><th>本站模块</th><th>页号</th><th>覆盖</th><th>学习</th><th>真题</th></tr></thead><tbody>';
      (ch.maps || []).forEach(function (m) {
        var anchor = "s_" + ch.web + "_s" + m.mod + "_0";
        var cov = m.cover === "全" ? "全" : "部分";
        var tbnum = (String(m.tb).match(/第\s*(\d+)\s*章/) || [])[1];
        var ztCell = tbnum ? '<a href="zhenti.html?ch=' + tbnum + '">🎓 做真题</a>' : "—";
        html += "<tr><td>" + esc(m.tb) + "</td><td>" + esc(m.modName || ("模块" + m.mod)) + "</td><td>" + esc(m.pages) + "</td><td>" + esc(cov) + "</td>" +
          '<td><a href="' + ch.web + '.html#' + anchor + '">去学习 →</a></td><td>' + ztCell + '</td></tr>';
      });
      html += "</tbody></table>";
      if (ch.gaps && ch.gaps.length) {
        html += '<div class="tb-gaps">⚠️ 教材未讲（需自己看书补）：<ul>' +
          ch.gaps.map(function (g) { return "<li>" + esc(g) + "</li>"; }).join("") + "</ul></div>";
      }
      html += "</div>";
    });
    host.innerHTML = html;
  }

  /* ================= glossary page ================= */
  function renderGlossary() {
    var data = window.GLOSSARY || [];
    var host = document.getElementById("glist");
    var chips = document.getElementById("gchips");
    var search = document.getElementById("gsearch");
    var cnt = document.getElementById("gcount");
    if (!host) return;
    if (cnt) cnt.textContent = data.length;
    var names = chNames();
    var cur = "all";
    var chs = {}; data.forEach(function (g) { if (g.ch) chs[g.ch] = 1; });
    var bAll = el("button", "on", "全部"); bAll.dataset.ch = "all";
    bAll.onclick = function () { cur = "all"; syncChips(); render(); }; chips.appendChild(bAll);
    Object.keys(chs).sort().forEach(function (c) {
      var b = el("button", "", names[c] || c); b.dataset.ch = c;
      b.onclick = function () { cur = c; syncChips(); render(); }; chips.appendChild(b);
    });
    function syncChips() { Array.prototype.forEach.call(chips.children, function (b) { b.classList.toggle("on", (b.dataset.ch || "all") === cur); }); }
    function render() {
      var q = (search && search.value || "").trim().toLowerCase();
      var html = "";
      data.filter(function (g) {
        return (cur === "all" || g.ch === cur) && (!q || (g.t + " " + (g.en || "") + " " + g.d).toLowerCase().indexOf(q) >= 0);
      }).forEach(function (g) {
        html += '<div class="gitem"><div class="gt">' + esc(g.t) +
          (g.en ? ' <span class="gen">' + esc(g.en) + "</span>" : "") +
          '<span class="gch">' + esc(names[g.ch] || g.ch || "") + "</span></div>" +
          '<div class="gd">' + esc(g.d) + "</div></div>";
      });
      host.innerHTML = html || '<p class="empty">没有匹配的术语。</p>';
    }
    if (search) search.oninput = render;
    render();
  }

  /* ================= index page ================= */
  function renderIndex() {
    var list = document.getElementById("list");
    var M = window.MANIFEST || [];
    M.forEach(function (m) {
      var c = el("div", "card");
      var chForIndex = (window.CHAPTERS || {})[m.id];
      var s = chapterStats(m.id, chForIndex || { modules: [] });
      if (!chForIndex) s.slides = m.n_slides || 0;
      c.innerHTML =
        '<div class="row"><h2>' + esc(m.title) + '</h2><span class="badge">' + m.n_slides + " 页 · " + m.n_q + " 题</span></div>" +
        '<p class="topics">' + esc(m.sub2) + "</p>" +
        '<div class="prog"><i style="width:' + (s.slides ? Math.round(s.seen * 100 / s.slides) : 0) + '%"></i></div>' +
        '<p class="topics">概念已读 ' + s.seen + "/" + s.slides + " ｜ 正确率 " + (s.rate == null ? "—" : s.rate + "%") + " ｜ 错题 " + s.wrong + " 题</p>";
      var a = el("a", "go", "开始学习 →"); a.href = m.id + ".html"; c.appendChild(a);
      list.appendChild(c);
    });
    renderOverview();
    renderDashboard();
    renderPlan();
    var bAll = document.getElementById("backupAll"), rAll = document.getElementById("restoreAll"), fAll = document.getElementById("fileAll");
    if (bAll) bAll.onclick = backupAll;
    var bExp = document.getElementById("exportAll");
    if (bExp) bExp.onclick = exportAllPDF;
    if (rAll && fAll) { rAll.onclick = function () { fAll.click(); }; fAll.onchange = function () { if (fAll.files[0]) restoreAll(fAll.files[0]); }; }
  }

  function renderOverview() {
    var host = document.getElementById("overview"); if (!host) return;
    var M = window.MANIFEST || [];
    var rows = "", tW = 0, tOK = 0, tMiss = 0, any = false;
    M.forEach(function (m) {
      var ch = window.CHAPTERS[m.id];
      var s = chapterStats(m.id, ch || { modules: [] });
      if (s.seen || s.ok || s.miss || s.wrong) any = true;
      tW += s.wrong; tOK += s.ok; tMiss += s.miss;
      rows += "<tr><td>" + esc(m.title) + "</td><td>" + s.seen + "/" + s.slides + "</td><td>" +
        (s.rate == null ? "—" : s.rate + "%") + "</td><td>" + s.wrong + "</td></tr>";
    });
    if (!any) { host.innerHTML = '<p class="empty">本设备还没有学习记录。打开任意一章开始学习，记录只存在这台设备。</p>'; return; }
    host.innerHTML = '<table class="tbl"><thead><tr><th>章节</th><th>概念已读</th><th>正确率</th><th>错题</th></tr></thead><tbody>' +
      rows + '<tr style="font-weight:700"><td>合计</td><td>—</td><td>' + ((tOK + tMiss) ? Math.round(tOK * 100 / (tOK + tMiss)) + "%" : "—") + "</td><td>" + tW + "</td></tr></tbody></table>";
  }

  function backupAll() {
    var out = {};
    (window.MANIFEST || []).forEach(function (m) {
      ["mcq", "judge", "fill", "self", "seen", "text", "wrong", "hw", "last"].forEach(function (k) {
        var v = jget(skey(m.id, k), null); if (v != null) out[skey(m.id, k)] = v;
      });
    });
    var blob = new Blob([JSON.stringify({ v: 1, all: true, data: out }, null, 1)], { type: "application/json" });
    var a = el("a"); a.href = URL.createObjectURL(blob); a.download = "biochem-backup-all.json"; a.click();
  }
  function restoreAll(file) {
    var r = new FileReader();
    r.onload = function () {
      try { var obj = JSON.parse(r.result); var d = obj.data || obj;
        Object.keys(d).forEach(function (k) { if (k.indexOf(PREFIX) === 0) jset(k, d[k]); });
        alert("恢复成功，页面将刷新。"); location.reload();
      } catch (e) { alert("文件解析失败：" + e.message); }
    };
    r.readAsText(file);
  }

  /* ================= global wrong page ================= */
  function renderWrongPage() {
    var host = document.getElementById("wronghost");
    var M = window.MANIFEST || [];
    var want = "";
    try { want = new URLSearchParams(window.location.search).get("ch") || ""; } catch (e) { }
    if (want) M = M.filter(function (m) { return m.id === want; });
    var total = 0;
    M.forEach(function (m) {
      var ch = window.CHAPTERS[m.id]; if (!ch) return;
      var list = wrongList(m.id);
      if (!list.length) return;
      total += list.length;
      var sec = el("section");
      sec.appendChild(el("h2", "", (want ? "本章错题本：" : "") + esc(m.title) + "（" + list.length + "）"));
      var qmap = allQuestionMap(ch);
      list.slice().reverse().forEach(function (e) {
        sec.appendChild(wrongItem(m.id, e, qmap[e.id], function () { }));
      });
      host.appendChild(sec);
    });
    if (!total) host.innerHTML = '<p class="empty">' + (want ? "本章还没有错题记录。" : "还没有错题记录。去各章练习，答错的题会自动进入这里。") + '</p>';
    var top = document.getElementById("wrongtop");
    if (top) {
      top.innerHTML = want ? '<a class="navbtn" style="width:auto;display:inline-block;text-decoration:none" href="' + encodeURIComponent(want) + '.html">返回本章</a> <a class="navbtn" style="width:auto;display:inline-block;text-decoration:none" href="wrong.html">看全部错题</a>' : '<a class="navbtn" style="width:auto;display:inline-block;text-decoration:none" href="bc.html">返回 bc01–14 目录</a>';
    }
  }

  /* ---------- 动画自适应高度（消除内层滚动） ---------- */
  window.addEventListener("message", function (ev) {
    var d = ev.data;
    if (!d || !d.__animResize || typeof d.h !== "number") return;
    var frames = document.querySelectorAll("iframe.animframe");
    for (var i = 0; i < frames.length; i++) {
      if (frames[i].contentWindow === ev.source) {
        frames[i].style.height = Math.max(140, Math.ceil(d.h)) + "px";
        break;
      }
    }
  });

  /* ================= 老师PPT章节测试独立入口 ================= */
  function pptTeacherChapters() {
    return (window.MANIFEST || []).filter(function (m) { return String(m.id || "").indexOf("t-") === 0 && window.CHAPTERS && window.CHAPTERS[m.id]; });
  }
  function pptTeacherProgress(cid, ch) {
    ensureTeacherExamStyle(ch); ensureTeacherCalc(ch);
    var total = 0, done = 0, ok = 0;
    ["mcq", "judge", "fill", "term", "short", "calc"].forEach(function (k) {
      (ch[k] || []).forEach(function (q) { var st = chapterTestStatus(cid, q, k); total++; if (st.done) { done++; if (st.ok) ok++; } });
    });
    return { total: total, done: done, ok: ok, rate: done ? Math.round(ok * 100 / done) : null };
  }
  function renderPptTestsSection(host) {
    if (!host) return;
    host.innerHTML = "";
    pptTeacherChapters().forEach(function (m) {
      var ch = window.CHAPTERS[m.id], pr = pptTeacherProgress(m.id, ch), wrong = wrongList(m.id).length;
      var a = el("a", "navbtn", "进入本章PPT测试 →");
      a.href = "teacher/ppt-tests.html?ch=" + encodeURIComponent(m.id);
      a.style.cssText = "width:auto;margin:6px 0 0;font-size:12.5px;padding:6px 10px;text-decoration:none;display:inline-block";
      var c = el("div", "statsbox"); c.style.cssText = "padding:10px 12px;margin:0;display:flex;flex-direction:column;gap:4px";
      c.innerHTML = '<b style="font-size:14px">' + esc(m.title) + '</b><div class="hint">' + pr.total + ' 题 · 已做 ' + pr.done + ' · 正确率 ' + (pr.rate == null ? "—" : pr.rate + "%") + ' · 错题 ' + wrong + '</div>';
      c.appendChild(a); host.appendChild(c);
    });
  }
  var PPT_CATS = [["绪论与分子基础", ["t-intro"]], ["蛋白质", ["t-aa", "t-primary", "t-struct1", "t-struct2", "t-struct_review", "t-protein_props"]], ["酶", ["t-enzyme_intro", "t-enzyme_kinetics", "t-enzyme_mech", "t-enzyme_reg", "t-ribozyme"]], ["核酸", ["t-nucleic_intro", "t-nucleic_struct", "t-nucleic_props", "t-nucleic_methods"]], ["维生素和辅酶", ["t-vitamins"]], ["复习", ["t-review12", "t-enzyme-vit"]]];
  function renderPPTTestPage() {
    var host = document.getElementById("pptHost"); if (!host) return;
    host.innerHTML = "";
    var cid = ""; try { cid = new URLSearchParams(location.search).get("ch") || ""; } catch (e) { }
    if (!cid || !window.CHAPTERS || !window.CHAPTERS[cid]) {
      host.innerHTML = '<div class="statsbox"><b>选择老师PPT教程对应章节，直接做本章章节测试</b><div class="hint" style="margin-top:4px">按蛋白质、酶、核酸、维生素等分类；包含题目、解析、做题记录、知识点掌握度与错题本；记录与老师PPT教程章节页同步。</div></div>';
      var used = {};
      PPT_CATS.forEach(function (cat) {
        var ms = cat[1].map(function (id) { used[id] = 1; var m = null; pptTeacherChapters().forEach(function (x) { if (x.id === id) m = x; }); return m; }).filter(Boolean);
        if (!ms.length) return;
        var sec = el("div", "statsbox"); sec.style.cssText = "margin-top:10px";
        var h = el("h3", "", cat[0]); h.style.cssText = "margin:0 0 8px;color:#1f5c8b"; sec.appendChild(h);
        var grid = el("div", ""); grid.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px";
        ms.forEach(function (m) {
          var ch = window.CHAPTERS[m.id], pr = pptTeacherProgress(m.id, ch), wrong = wrongList(m.id).length;
          var a = el("a", "navbtn", "进入本章PPT测试 →");
          a.href = "ppt-tests.html?ch=" + encodeURIComponent(m.id);
          a.style.cssText = "width:auto;margin:6px 0 0;font-size:13px;padding:6px 11px;text-decoration:none;display:inline-block";
          var c = el("div", "statsbox"); c.style.cssText = "padding:12px 14px;margin:0;display:flex;flex-direction:column;gap:5px";
          c.innerHTML = '<b style="font-size:15px">' + esc(m.title) + '</b><div class="hint">' + esc(m.sub2 || "") + '</div><div class="hint">' + pr.total + ' 题 · 已做 ' + pr.done + ' · 正确率 ' + (pr.rate == null ? "—" : pr.rate + "%") + ' · 错题 ' + wrong + ' 题</div>';
          c.appendChild(a); grid.appendChild(c);
        });
        sec.appendChild(grid); host.appendChild(sec);
      });
      var rest = pptTeacherChapters().filter(function (m) { return !used[m.id]; });
      if (rest.length) { var sec2 = el("div", "statsbox"); sec2.style.cssText = "margin-top:10px"; sec2.appendChild(el("h3", "", "其他")); var g2 = el("div", ""); g2.style.cssText = "display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px"; rest.forEach(function (m) { var a = el("a", "navbtn", m.title); a.href = "ppt-tests.html?ch=" + encodeURIComponent(m.id); a.style.cssText = "width:auto;font-size:13px;padding:7px 10px;text-decoration:none"; g2.appendChild(a); }); sec2.appendChild(g2); host.appendChild(sec2); }
      return;
    }
    var m = null; (window.MANIFEST || []).forEach(function (x) { if (x.id === cid) m = x; });
    if (!m) m = { id: cid, title: cid, sub2: "" };
    var head = el("div", "statsbox"); head.style.cssText = "margin-bottom:10px";
    head.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><div><b style="font-size:17px">📝 ' + esc(m.title) + ' · 老师PPT章节测试</b><div class="hint" style="margin-top:3px">' + esc(m.sub2 || "") + '｜做题记录、知识点掌握度与错题本和章节页同步</div></div><a class="navbtn" href="ppt-tests.html" style="width:auto;margin:0;text-decoration:none;display:inline-block">← 返回PPT章节列表</a></div>';
    host.appendChild(head);
    var ch = window.CHAPTERS[cid];
    var pdfOrig = renderPdfOriginal(ch);
    if (pdfOrig) host.appendChild(pdfOrig);
    var sec = renderChapterTest(cid, ch);
    if (sec) {
      var d = sec.querySelector("details.test-wrap"); if (d) d.open = true;
      var title = sec.querySelector("h2"); if (title) title.textContent = "📝 " + m.title + " · 本章章节测试（老师PPT重点 · 按题型分类）";
      host.appendChild(sec);
    } else host.appendChild(el("p", "empty", "本章暂无章节测试。"));
    var bar = el("div", "navbtns");
    var back = el("a", "navbtn", "← 返回老师PPT章节列表"); back.href = "ppt-tests.html"; back.style.cssText = "width:auto;display:inline-block;text-decoration:none"; bar.appendChild(back);
    var full = el("a", "navbtn", "打开本章完整老师PPT教程 →"); full.href = (location.pathname.indexOf("/teacher/") >= 0 ? "" : "teacher/") + cid + ".html"; full.style.cssText = "width:auto;display:inline-block;text-decoration:none"; bar.appendChild(full);
    host.appendChild(bar);
  }

  /* ================= boot ================= */
  document.addEventListener("DOMContentLoaded", function () {
    if ("serviceWorker" in navigator) { try { navigator.serviceWorker.register("sw.js").catch(function () { }); } catch (e) { } }
    maybeRemind(); setInterval(maybeRemind, 60000);
    var page = document.body.dataset.page;
    if (page === "chapter") renderChapter(document.body.dataset.ch);
    else if (page === "index") renderIndex();
    else if (page === "ppt-tests") renderPPTTestPage();
    else if (page === "wrong") renderWrongPage();
    else if (page === "glossary") renderGlossary();
    else if (page === "review") renderReview();
    else if (page === "flashcards") renderFlashcards();
    else if (page === "exam") renderExam();
    else if (page === "diag") renderDiag();
    else if (page === "textbook") renderTextbook();
    else if (page === "zhenti") renderZhenti();
  });

  window.CELL = {
    backupAll: backupAll, restoreAll: restoreAll, exportChapterPDF: exportChapterPDF,
    exportAllPDF: exportAllPDF, buildChapterDoc: buildChapterDoc,
    srsRate: srsRate, srsDue: srsDue, srsCount: srsCount, srsGet: srsGet,
    kpRecord: kpRecord, kpMastery: kpMastery, streakCount: streakCount, taskState: taskState
  };
})();
