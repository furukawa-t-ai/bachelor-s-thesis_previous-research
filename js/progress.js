/* 保存（localStorage）・論文の選択状態・進捗判定・バックアップ */
(function () {
  'use strict';

  var PREFIX = 'thesisMaterial.v1.';
  var memory = {};          // 保存できない環境でも動作を続けるための控え
  var storageOk = true;

  try {
    localStorage.setItem(PREFIX + '__test', '1');
    localStorage.removeItem(PREFIX + '__test');
  } catch (e) {
    storageOk = false;
  }

  function notify(key) {
    document.dispatchEvent(new CustomEvent('store-change', { detail: { key: key } }));
  }

  var Store = {
    prefix: PREFIX,
    isOk: function () { return storageOk; },
    get: function (key, def) {
      if (Object.prototype.hasOwnProperty.call(memory, key)) return memory[key];
      if (storageOk) {
        try {
          var raw = localStorage.getItem(PREFIX + key);
          if (raw !== null) { memory[key] = JSON.parse(raw); return memory[key]; }
        } catch (e) { /* 壊れた値は無視 */ }
      }
      return def;
    },
    set: function (key, value) {
      memory[key] = value;
      if (storageOk) {
        try {
          localStorage.setItem(PREFIX + key, JSON.stringify(value));
          var meta = Store.rawGet('meta') || { createdAt: new Date().toISOString(), schema: 1 };
          meta.updatedAt = new Date().toISOString();
          localStorage.setItem(PREFIX + 'meta', JSON.stringify(meta));
        } catch (e) {
          storageOk = false;
          document.dispatchEvent(new CustomEvent('storage-failed'));
        }
      }
      notify(key);
    },
    rawGet: function (key) {
      try { var raw = localStorage.getItem(PREFIX + key); return raw === null ? null : JSON.parse(raw); } catch (e) { return null; }
    },
    allKeys: function () {
      var keys = {};
      Object.keys(memory).forEach(function (k) { keys[k] = true; });
      if (storageOk) {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (k && k.indexOf(PREFIX) === 0) keys[k.slice(PREFIX.length)] = true;
        }
      }
      return Object.keys(keys).filter(function (k) { return k !== '__test'; });
    },
    exportAll: function () {
      var data = {};
      Store.allKeys().forEach(function (k) { data[k] = Store.get(k); });
      return { format: 'thesisMaterial.v1', exportedAt: new Date().toISOString(), data: data };
    },
    importAll: function (obj) {
      if (!obj || obj.format !== 'thesisMaterial.v1' || typeof obj.data !== 'object') {
        throw new Error('この教材のバックアップファイルではありません。');
      }
      Store.resetAll(true);
      Object.keys(obj.data).forEach(function (k) { Store.set(k, obj.data[k]); });
      notify('*');
    },
    resetAll: function (silent) {
      Store.allKeys().forEach(function (k) {
        delete memory[k];
        if (storageOk) { try { localStorage.removeItem(PREFIX + k); } catch (e) { /* 無視 */ } }
      });
      memory = {};
      if (!silent) notify('*');
    }
  };

  /* ---------- 論文 ---------- */
  var Papers = {
    data: null, config: null,
    init: function (papersJson, config) { Papers.data = papersJson.papers; Papers.config = config; },
    state: function () {
      var s = Store.get('papers', null) || {};
      return { sel: s.sel || {}, url: s.url || {}, reason: s.reason || {}, own: s.own || [] };
    },
    save: function (s) { Store.set('papers', s); },
    all: function () {
      var s = Papers.state();
      var presets = Papers.data.map(function (p) { return Object.assign({}, p); });
      var own = s.own.map(function (p) { return Object.assign({ preset: false }, p); });
      return presets.concat(own);
    },
    byId: function (id) {
      return Papers.all().filter(function (p) { return p.id === id; })[0] || null;
    },
    selected: function () {
      var s = Papers.state();
      return Papers.all().filter(function (p) { return s.sel[p.id]; });
    },
    label: function (p) {
      if (!p) return '';
      var names = p.surnames && p.surnames.length ? p.surnames : (p.authors || []).map(Citation.surnameOf);
      return Citation.inTextNarrative(names, p.year) + ' ' + (p.title || '（題名未入力）');
    }
  };

  /* ---------- 判定の補助 ---------- */
  function filled(v, min) { return typeof v === 'string' && Citation.countChars(v) >= (min || 1); }

  var RECORD_FIELDS = ['authorYear', 'journal', 'issue', 'theory', 'purpose', 'variables', 'method', 'result', 'limitation', 'memo'];

  function recordComplete(rec) {
    if (!rec) return false;
    return RECORD_FIELDS.every(function (f) { return filled(rec[f]); });
  }

  /* 課題ごとの「保存済み」判定 */
  function isTaskDone(task) {
    var id = task.id;
    var sel = Papers.selected();
    switch (task.type) {
      case 'choice':
      case 'classify':
      case 'sort': {
        var q = Store.get('quiz.' + id, null);
        return !!(q && q.checked);
      }
      case 'write':
      case 'template': {
        var w = Store.get('write.' + id, {}) || {};
        return (task.fields || []).every(function (f) { return filled(w[f.id], f.minChars); });
      }
      case 'compare': {
        var c = Store.get('write.' + id, {}) || {};
        var ok = (task.fields || []).every(function (f) { return filled(c[f.id], f.minChars); });
        return ok && !!Store.get('shown.' + id, false);
      }
      case 'dictRead': {
        var d = Store.get('write.' + id, {}) || {};
        return filled(d.text, task.minChars) && !!Store.get('shown.' + id, false);
      }
      case 'paperRegister': {
        if (sel.length < Papers.config.minPapers) return false;
        var st = Papers.state();
        return sel.every(function (p) {
          if (!filled(st.url[p.id] || p.ownUrl || '', 5)) return false;
          if (!p.preset) {
            return filled((p.authors || []).join(''), 1) && filled(p.year) && filled(p.title) && filled(p.journal) && filled(p.volume) && filled(p.pages);
          }
          return true;
        });
      }
      case 'paperReason': {
        if (sel.length < Papers.config.minPapers) return false;
        var rs = Papers.state().reason;
        return sel.every(function (p) { return filled(rs[p.id], task.minChars); });
      }
      case 'recordCompare': {
        return recordComplete(Store.get('s2.mock', null)) && !!Store.get('shown.' + id, false);
      }
      case 'recordPapers': {
        var recs = Store.get('s2.rec', {}) || {};
        return sel.filter(function (p) { return recordComplete(recs[p.id]); }).length >= (task.minPapersComplete || 2);
      }
      case 'confirm':
        return !!Store.get('confirm.' + id, false);
      case 'reviewVariables': {
        var rv = Store.get('s3.rev', {}) || {};
        var recs2 = Store.get('s2.rec', {}) || {};
        return sel.filter(function (p) { return rv[p.id] && recs2[p.id] && filled(recs2[p.id].variables); }).length >= (task.minPapersComplete || 2);
      }
      case 'matrix': {
        var m = Store.get('s4.matrix', {}) || {};
        return sel.filter(function (p) {
          var row = m[p.id];
          if (!row) return false;
          return task.requiredColumns.every(function (k) {
            return k === 'gapTypes' ? (row.gapTypes && row.gapTypes.length > 0) : filled(row[k]);
          });
        }).length >= (task.minPapersComplete || 2);
      }
      case 'questions': {
        var items = Store.get('s4.own', []) || [];
        return items.filter(function (it) {
          return filled(it.question, 15) && filled(it.paper) && filled(it.gapType) && filled(it.gapNote, 10);
        }).length >= (task.minItems || 2);
      }
      case 'builder': {
        if (sel.length < Papers.config.minPapers) return false;
        var b = Store.get('s5.biblio', {}) || {};
        return sel.every(function (p) { return Citation.entryComplete(b[p.id], task); });
      }
      case 'parts': {
        var parts = Store.get('s6.parts', {}) || {};
        return (task._parts || []).every(function (pt) { return filled(parts[pt.id], pt.minChars); });
      }
      case 'convertCompare': {
        return !!Store.get('shown.' + id, false);
      }
      default:
        return false;
    }
  }

  /* 課題に手を付けたか（進行中の判定用） */
  function isTaskStarted(task) {
    var keys = ['quiz.' + task.id, 'write.' + task.id, 'shown.' + task.id, 'confirm.' + task.id];
    var map = { paperRegister: 'papers', paperReason: 'papers', recordCompare: 's2.mock', recordPapers: 's2.rec',
      reviewVariables: 's3.rev', matrix: 's4.matrix', questions: 's4.own', builder: 's5.biblio', parts: 's6.parts' };
    if (map[task.type]) keys.push(map[task.type]);
    return keys.some(function (k) {
      var v = Store.get(k, null);
      if (v === null || v === undefined || v === false) return false;
      if (typeof v === 'object') return Object.keys(v).length > 0;
      return true;
    });
  }

  var Progress = {
    steps: [],
    init: function (steps) { Progress.steps = steps; },
    requiredTasks: function (step) {
      var ids = step.completion.requiredTasks;
      return step.tasks.filter(function (t) { return ids.indexOf(t.id) >= 0; });
    },
    stepStatus: function (step) {
      var req = Progress.requiredTasks(step);
      var done = req.filter(isTaskDone).length;
      if (done === req.length) return { code: 'done', label: '完了', icon: '✓', done: done, total: req.length };
      var started = done > 0 || step.tasks.some(isTaskStarted);
      return started
        ? { code: 'doing', label: '進行中', icon: '◐', done: done, total: req.length }
        : { code: 'todo', label: '未着手', icon: '○', done: done, total: req.length };
    },
    overall: function () {
      var total = 0, done = 0;
      Progress.steps.forEach(function (s) {
        var req = Progress.requiredTasks(s);
        total += req.length;
        done += req.filter(isTaskDone).length;
      });
      return { total: total, done: done, percent: total ? Math.round(done / total * 100) : 0 };
    },
    isTaskDone: isTaskDone,
    RECORD_FIELDS: RECORD_FIELDS,
    recordComplete: recordComplete
  };

  window.Store = Store;
  window.Papers = Papers;
  window.Progress = Progress;
})();
