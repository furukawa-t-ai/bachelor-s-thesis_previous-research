/* 課題の部品：クイズ（選択・分類・並べ替え）、記述欄、見比べ、論文の登録・記録、マトリクス、書式ビルダーなど */
(function () {
  'use strict';

  /* ---------- DOMの補助 ---------- */
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), v);
        else if (k === 'value') el.value = v;
        else if (k === 'checked') el.checked = !!v;
        else if (k === 'disabled') el.disabled = !!v;
        else if (k === 'selected') el.selected = !!v;
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { append(el, x); }); return; }
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }

  /* URLを含む文をリンクつきで表示 */
  function linkify(text) {
    var parts = String(text).split(/(https?:\/\/[^\s）)」、。]+)/);
    return parts.map(function (p) {
      return /^https?:\/\//.test(p) ? h('a', { href: p, target: '_blank', rel: 'noopener' }, p, h('span', { class: 'visually-hidden', text: '（新しいタブで開きます）' })) : p;
    });
  }

  /* 再読み込みしても同じ順番になる並べ替え */
  function hashStr(s) { var x = 2166136261; for (var i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; }
  function seededShuffle(arr, seed) {
    var a = arr.slice(), r = hashStr(seed) || 1;
    for (var i = a.length - 1; i > 0; i--) {
      r = Math.imul(r ^ (r >>> 15), 2246822507) >>> 0; r = (r ^ (r >>> 13)) >>> 0;
      var j = r % (i + 1); var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function count(s) { return Citation.countChars(s); }

  function counterText(v, min, target) {
    var n = count(v);
    var t = n + '字';
    if (target) t += '（目安' + target + '字）';
    else if (min) t += n >= min ? '' : '（' + min + '字以上で保存済みになります）';
    return t;
  }

  /* 入力欄（ラベル・説明・文字数カウンタつき） */
  function textField(o) {
    var id = o.id;
    var input = o.single
      ? h('input', { type: o.inputType || 'text', id: id, value: o.value || '', placeholder: o.placeholder || null, autocomplete: 'off', inputmode: o.inputmode || null })
      : h('textarea', { id: id, rows: o.rows || 3, placeholder: o.placeholder || null }, o.value || '');
    if (!o.single) input.value = o.value || '';
    var helpId = o.help ? id + '-help' : null;
    var cntId = o.noCounter ? null : id + '-count';
    var desc = [helpId, cntId].filter(Boolean).join(' ');
    if (desc) input.setAttribute('aria-describedby', desc);
    var counter = o.noCounter ? null : h('p', { class: 'counter', id: cntId, text: counterText(o.value, o.minChars, o.target) });
    input.addEventListener('input', function () {
      if (counter) counter.textContent = counterText(input.value, o.minChars, o.target);
      if (o.onInput) o.onInput(input.value);
    });
    return h('div', { class: 'field' },
      h('label', { for: id, class: 'field-label' }, o.label, o.required ? h('span', { class: 'req', text: '（必須）' }) : null),
      o.help ? h('p', { class: 'field-help', id: helpId, text: o.help }) : null,
      input, counter);
  }

  function badge(text, kind) { return h('span', { class: 'badge badge-' + (kind || 'plain'), text: text }); }
  function fictionalBadge() { return badge('架空', 'fictional'); }

  function callout(kind, title, body) {
    var role = kind === 'error' ? 'alert' : null;
    return h('div', { class: 'callout callout-' + kind, role: role },
      title ? h('p', { class: 'callout-title' }, (kind === 'caution' ? '注意：' : kind === 'error' ? 'エラー：' : '') + title) : null,
      body);
  }

  /* クリップボードへコピー（失敗したら手動コピー欄を出す） */
  function copyText(text, statusEl, fallbackHost) {
    function fallback() {
      statusEl.textContent = '自動でコピーできませんでした。下の欄の文字を全部選択してコピーしてください。';
      if (fallbackHost) {
        fallbackHost.textContent = '';
        var ta = h('textarea', { class: 'copy-fallback', rows: 8, 'aria-label': 'コピー用のテキスト', readonly: true });
        ta.value = text;
        fallbackHost.appendChild(ta);
        ta.focus(); ta.select();
      }
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () {
        statusEl.textContent = '✓ コピーしました。';
      }, fallback);
    } else {
      fallback();
    }
  }

  /* ---------- 課題の見出し ---------- */
  var TYPE_LABEL = { A: 'A 自動採点', B: 'B 見比べ', C: 'C 記述' };
  function taskKind(task) {
    if (['choice', 'classify', 'sort'].indexOf(task.type) >= 0) return 'A';
    if (['compare', 'recordCompare', 'sampleCompare', 'dictRead', 'reviewVariables', 'convertCompare', 'examples'].indexOf(task.type) >= 0) return 'B';
    if (task.type === 'confirm' || task.type === 'checklist') return null;
    return 'C';
  }

  function taskHeader(task, num) {
    var k = taskKind(task);
    return h('header', { class: 'task-header' },
      h('h3', { class: 'task-title', id: 'h-' + task.id }, (num ? '課題' + num + '　' : '') + task.title),
      h('p', { class: 'task-meta' },
        task.required ? badge('必須', 'required') : badge('任意', 'optional'),
        k ? badge(TYPE_LABEL[k]) : null,
        task.minutes ? badge('目安' + task.minutes + '分') : null,
        task.fictional ? fictionalBadge() : null,
        task.required ? h('span', { class: 'task-status', 'data-status-for': task.id }) : null));
  }

  function updateStatus(container) {
    (container || document).querySelectorAll('[data-status-for]').forEach(function (el) {
      var task = Widgets._tasks[el.getAttribute('data-status-for')];
      if (!task) return;
      var done = Progress.isTaskDone(task);
      el.className = 'task-status ' + (done ? 'is-done' : 'is-todo');
      el.textContent = done ? '✓ 保存済み' : '○ 未完了';
    });
  }

  /* ---------- A：選択クイズ ---------- */
  function renderChoice(task) {
    var key = 'quiz.' + task.id;
    var st = Store.get(key, null) || { answers: {}, checked: false };
    var live = h('p', { class: 'quiz-summary', 'aria-live': 'polite' });
    var feedbacks = [];
    var qs = task.questions.map(function (q, i) {
      var opts = q.options ? seededShuffle(q.options, task.id + i) : task.optionsAll;
      var correct = q.options ? q.options[q.answer] : q.answer;
      var name = task.id + '-q' + i;
      var fb = h('div', { class: 'feedback', id: name + '-fb' });
      feedbacks.push({ el: fb, correct: correct, explain: q.explain, i: i });
      return h('fieldset', { class: 'quiz-q' },
        h('legend', null, h('span', { class: 'qnum', text: '問' + (i + 1) }), ' ', q.q),
        h('div', { class: 'options' }, opts.map(function (opt, j) {
          var oid = name + '-o' + j;
          return h('div', { class: 'option' },
            h('input', { type: 'radio', name: name, id: oid, value: opt, checked: st.answers[i] === opt,
              onchange: function () { st.answers[i] = opt; Store.set(key, st); fb.textContent = ''; } }),
            h('label', { for: oid, text: opt }));
        })),
        fb);
    });
    function check(announce) {
      var answered = Object.keys(st.answers).length;
      if (answered < task.questions.length) {
        live.textContent = '未回答の問題が' + (task.questions.length - answered) + '問あります。すべて答えてから答え合わせをしてください。';
        return;
      }
      var ok = 0;
      feedbacks.forEach(function (f) {
        var right = st.answers[f.i] === f.correct;
        if (right) ok++;
        showFeedback(f.el, right, f.correct, f.explain);
      });
      st.checked = true; Store.set(key, st);
      if (announce !== false) live.textContent = task.questions.length + '問中' + ok + '問正解です。解説を読んで確認しましょう。';
    }
    var wrap = h('div', { class: 'quiz' }, task.instruction ? h('p', { class: 'instruction', text: task.instruction }) : null, qs,
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn btn-primary', onclick: check }, '答え合わせ'),
        h('button', { type: 'button', class: 'btn', onclick: function () {
          st = { answers: {}, checked: st.checked }; Store.set(key, st);
          wrap.querySelectorAll('input[type=radio]').forEach(function (r) { r.checked = false; });
          feedbacks.forEach(function (f) { f.el.textContent = ''; });
          live.textContent = '回答を消しました。もう一度挑戦できます。';
        } }, 'やり直す')),
      live);
    if (st.checked && Object.keys(st.answers).length === task.questions.length) check(false);
    return wrap;
  }

  function showFeedback(el, right, correct, explain) {
    el.textContent = '';
    el.className = 'feedback ' + (right ? 'is-ok' : 'is-ng');
    append(el, [
      h('p', { class: 'feedback-head' }, right ? '✓ 正解' : '✕ 不正解（正解：' + correct + '）'),
      explain ? h('p', { text: explain }) : null
    ]);
  }

  /* ---------- A：分類 ---------- */
  function renderClassify(task) {
    var key = 'quiz.' + task.id;
    var st = Store.get(key, null) || { answers: {}, checked: false };
    var live = h('p', { class: 'quiz-summary', 'aria-live': 'polite' });
    var order = seededShuffle(task.items.map(function (_, i) { return i; }), task.id);
    var feedbacks = [];
    var rows = order.map(function (i, n) {
      var it = task.items[i];
      var sid = task.id + '-c' + i;
      var fb = h('div', { class: 'feedback' });
      feedbacks.push({ el: fb, i: i, correct: it.answer });
      var sel = h('select', { id: sid, onchange: function () {
        if (sel.value) st.answers[i] = sel.value; else delete st.answers[i];
        Store.set(key, st); fb.textContent = '';
      } },
        h('option', { value: '', text: '選んでください' }),
        task.categories.map(function (c) { return h('option', { value: c, text: c, selected: st.answers[i] === c }); }));
      return h('div', { class: 'classify-item' },
        h('label', { for: sid }, h('span', { class: 'qnum', text: (n + 1) + '.' }), ' ', it.text), sel, fb);
    });
    function check(announce) {
      var answered = Object.keys(st.answers).length;
      if (answered < task.items.length) {
        live.textContent = '未回答が' + (task.items.length - answered) + '個あります。すべて選んでから答え合わせをしてください。';
        return;
      }
      var ok = 0;
      feedbacks.forEach(function (f) {
        var right = st.answers[f.i] === f.correct;
        if (right) ok++;
        showFeedback(f.el, right, f.correct, null);
      });
      st.checked = true; Store.set(key, st);
      if (announce !== false) live.textContent = task.items.length + '個中' + ok + '個正解です。';
      explainEl.hidden = false;
    }
    var explainEl = h('div', { class: 'explain', hidden: true }, task.explain ? h('p', null, h('strong', { text: '解説：' }), task.explain) : null);
    var wrap = h('div', { class: 'quiz' }, h('p', { class: 'instruction', text: task.instruction }),
      h('p', { class: 'field-help', text: '分類先：' + task.categories.join('／') }),
      rows,
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn btn-primary', onclick: check }, '答え合わせ'),
        h('button', { type: 'button', class: 'btn', onclick: function () {
          st = { answers: {}, checked: st.checked }; Store.set(key, st);
          wrap.querySelectorAll('select').forEach(function (s) { s.value = ''; });
          feedbacks.forEach(function (f) { f.el.textContent = ''; f.el.className = 'feedback'; });
          explainEl.hidden = true;
          live.textContent = '回答を消しました。';
        } }, 'やり直す')),
      live, explainEl);
    if (st.checked && Object.keys(st.answers).length === task.items.length) check(false);
    return wrap;
  }

  /* ---------- A：並べ替え（ボタン操作。ドラッグ不要） ---------- */
  function renderSort(task) {
    var key = 'quiz.' + task.id;
    var st = Store.get(key, null) || {};
    var n = task.items.length;
    if (!st.order || st.order.length !== n) {
      st.order = seededShuffle(task.items.map(function (_, i) { return i; }), task.id);
      if (st.order.every(function (v, i) { return v === i; })) st.order.reverse();
    }
    var live = h('p', { class: 'quiz-summary', 'aria-live': 'polite' });
    var list = h('ol', { class: 'sort-list' });
    var explainEl = h('div', { class: 'explain', hidden: true }, h('p', null, h('strong', { text: '解説：' }), task.explain));
    function draw(focusIdx, dir) {
      list.textContent = '';
      st.order.forEach(function (itemIdx, pos) {
        var up = h('button', { type: 'button', class: 'btn btn-small', disabled: pos === 0, 'aria-label': '「' + task.items[itemIdx] + '」を上へ', onclick: function () { move(pos, -1); } }, '↑ 上へ');
        var down = h('button', { type: 'button', class: 'btn btn-small', disabled: pos === n - 1, 'aria-label': '「' + task.items[itemIdx] + '」を下へ', onclick: function () { move(pos, 1); } }, '↓ 下へ');
        list.appendChild(h('li', { class: 'sort-item' }, h('span', { class: 'sort-text', text: task.items[itemIdx] }), h('span', { class: 'sort-btns' }, up, down)));
        if (focusIdx === pos) setTimeout(function () { var b = dir < 0 ? up : down; (b.disabled ? (dir < 0 ? down : up) : b).focus(); }, 0);
      });
    }
    function move(pos, d) {
      var t = st.order[pos]; st.order[pos] = st.order[pos + d]; st.order[pos + d] = t;
      Store.set(key, st);
      live.textContent = '「' + task.items[t] + '」を' + (pos + d + 1) + '番目に移動しました。';
      draw(pos + d, d);
    }
    draw();
    var preview = h('p', { class: 'sort-preview' });
    function check() {
      var right = st.order.every(function (v, i) { return v === i; });
      st.checked = true; Store.set(key, st);
      live.textContent = right ? '✓ 正解です。' : '✕ 正しい順番ではありません。正しい順番：' + task.items.join(' ');
      preview.textContent = '並べた結果：' + st.order.map(function (i) { return task.items[i]; }).join('');
      explainEl.hidden = false;
    }
    return h('div', { class: 'quiz' }, h('p', { class: 'instruction', text: task.instruction }), list,
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: check }, '答え合わせ')),
      live, preview, explainEl);
  }

  /* ---------- C：記述 ---------- */
  function renderWrite(task) {
    var key = 'write.' + task.id;
    var st = Store.get(key, null) || {};
    return h('div', null, h('p', { class: 'instruction', text: task.instruction }),
      task.fields.map(function (f) {
        return textField({ id: task.id + '-' + f.id, label: f.label, value: st[f.id], rows: f.rows, minChars: f.minChars, placeholder: f.placeholder,
          onInput: function (v) { st[f.id] = v; Store.set(key, st); } });
      }), autosaveNote());
  }

  function autosaveNote() { return h('p', { class: 'autosave', text: '入力は自動保存されます。' }); }

  /* B：模範例を見るボタン（自分の回答が書けたら押せる） */
  function modelReveal(task, isReady, renderModel) {
    var shownKey = 'shown.' + task.id;
    var host = h('div', { class: 'model-host', 'aria-live': 'polite' });
    var msg = h('p', { class: 'field-help' });
    function show() {
      if (!isReady()) { msg.textContent = '先に自分の回答をすべて書いてください。'; return; }
      msg.textContent = '';
      Store.set(shownKey, true);
      host.textContent = '';
      host.appendChild(renderModel());
    }
    var btn = h('button', { type: 'button', class: 'btn btn-primary', onclick: show }, '模範例を見る');
    var el = h('div', { class: 'model-area' }, h('div', { class: 'actions' }, btn), msg, host);
    if (Store.get(shownKey, false)) { host.appendChild(renderModel()); }
    return el;
  }

  function modelBox(title, content, checkPoints) {
    return h('div', { class: 'model' },
      h('p', { class: 'model-title' }, title || '模範例'),
      content,
      checkPoints && checkPoints.length ? h('div', null, h('p', { class: 'model-sub', text: '見比べる観点' }),
        h('ul', null, checkPoints.map(function (c) { return h('li', { text: c }); }))) : null,
      h('p', { class: 'field-help', text: '違いを見つけたら、自分の回答を直しましょう（直した内容も自動保存されます）。' }));
  }

  /* ---------- C：穴埋めテンプレート ---------- */
  function renderTemplate(task, ctx) {
    var key = 'write.' + task.id;
    var st = Store.get(key, null) || {};
    var preview = h('p', { class: 'template-preview' });
    var pcount = h('p', { class: 'counter' });
    function upd() {
      var text = task.template.replace(/\{(\w+)\}/g, function (_, k) { return st[k] ? st[k] : '　　'; });
      preview.textContent = text;
      pcount.textContent = '全体：' + count(text) + '字' + (task.targetChars ? '（目安' + task.targetChars + '字程度）' : '');
    }
    upd();
    var paperSel = null;
    if (task.selectPaper) {
      var sel = Papers.selected();
      var sid = task.id + '-paper';
      paperSel = h('div', { class: 'field' }, h('label', { for: sid, class: 'field-label', text: '対象の論文' }),
        sel.length ? h('select', { id: sid, onchange: function (e) { st.paper = e.target.value; Store.set(key, st); } },
          h('option', { value: '', text: '選んでください' }),
          sel.map(function (p) { return h('option', { value: p.id, text: Papers.label(p), selected: st.paper === p.id }); }))
          : needPapers());
    }
    return h('div', null,
      h('p', { class: 'instruction', text: task.instruction }),
      task.showTheme ? themeBox() : null,
      paperSel,
      task.fields.map(function (f) {
        return textField({ id: task.id + '-' + f.id, label: f.label, value: st[f.id], rows: 2, minChars: f.minChars, required: true,
          onInput: function (v) { st[f.id] = v; Store.set(key, st); upd(); } });
      }),
      h('div', { class: 'preview-box' }, h('p', { class: 'model-sub', text: 'できあがる文' }), preview, pcount),
      task.note ? h('p', { class: 'field-help', text: task.note }) : null,
      autosaveNote(),
      task.model ? modelReveal(task, function () {
        return task.fields.every(function (f) { return count(st[f.id]) >= (f.minChars || 1); });
      }, function () { return modelBox(task.fictional ? '模範例（架空の論文）' : '例', h('p', { text: task.model })); }) : null);
  }

  /* ---------- B：見比べ（記述＋模範例） ---------- */
  function renderCompare(task) {
    var key = 'write.' + task.id;
    var st = Store.get(key, null) || {};
    return h('div', null,
      h('p', { class: 'instruction', text: task.instruction }),
      task.terms ? termsList(task.terms) : null,
      task.fields.map(function (f) {
        return textField({ id: task.id + '-' + f.id, label: f.label, value: st[f.id], rows: 3, minChars: f.minChars,
          onInput: function (v) { st[f.id] = v; Store.set(key, st); } });
      }),
      autosaveNote(),
      modelReveal(task, function () {
        return task.fields.every(function (f) { return count(st[f.id]) >= (f.minChars || 1); });
      }, function () {
        return modelBox('例', h('dl', { class: 'model-list' }, task.fields.map(function (f) {
          return [h('dt', { text: f.label }), h('dd', { text: task.model[f.id] })];
        })), task.checkPoints);
      }));
  }

  /* ---------- B：辞書的読み ---------- */
  function renderDictRead(task, ctx) {
    var key = 'write.' + task.id;
    var st = Store.get(key, null) || {};
    var timerOut = h('p', { class: 'timer', 'aria-live': 'polite' });
    var timerId = null;
    function startTimer() {
      var left = task.timerSeconds;
      clearInterval(timerId);
      timerOut.textContent = '残り' + Math.floor(left / 60) + '分' + (left % 60) + '秒';
      timerId = setInterval(function () {
        left--;
        if (left <= 0) { clearInterval(timerId); timerOut.textContent = '時間になりました。書いた内容で模範例と見比べましょう。'; return; }
        if (left % 30 === 0) timerOut.textContent = '残り' + Math.floor(left / 60) + '分' + (left % 60) + '秒';
      }, 1000);
    }
    return h('div', null,
      h('p', { class: 'instruction', text: task.instruction }),
      h('p', { class: 'model-sub', text: '読む順序の例' }),
      h('ol', { class: 'order-list' }, task.order.map(function (o) { return h('li', { text: o }); })),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', onclick: startTimer }, 'タイマーを始める（3分・任意）')),
      timerOut,
      mockPaper(ctx.data.mock, { only: task.showSections, open: true, title: '模擬論文（架空）の結論と結果' }),
      textField({ id: task.id + '-text', label: 'この研究で分かったこと（1〜2文）', value: st.text, rows: 3, minChars: task.minChars,
        onInput: function (v) { st.text = v; Store.set(key, st); } }),
      autosaveNote(),
      modelReveal(task, function () { return count(st.text) >= task.minChars; }, function () {
        return modelBox('模範例（架空の論文）', h('p', { text: task.model }), task.checkPoints);
      }));
  }

  /* ---------- 模擬論文の表示 ---------- */
  function mockPaper(mock, o) {
    o = o || {};
    var secs = mock.sections.filter(function (s) { return !o.only || o.only.indexOf(s.id) >= 0; });
    return h('details', { class: 'mock-paper', open: o.open ? true : null },
      h('summary', null, o.title || '模擬論文（架空）を開く'),
      h('div', { class: 'mock-body' },
        callout('caution', '架空の論文です', h('p', { text: mock.fictionalNote })),
        o.only ? null : h('p', { class: 'mock-title', text: mock.title }),
        o.only ? null : h('p', { class: 'mock-meta', text: mock.authors.join('・') + '（' + mock.year + '）『' + mock.journal + '』' + mock.volume + '（' + mock.issue + '）：' + mock.pages }),
        secs.map(function (s) {
          return h('section', { class: 'mock-sec' }, h('h4', { text: s.name }), s.paragraphs.map(function (p) { return h('p', { text: p }); }));
        })));
  }

  function termsList(terms) {
    return h('dl', { class: 'terms' }, terms.map(function (t) { return [h('dt', { text: t.term }), h('dd', { text: t.desc })]; }));
  }

  function themeBox() {
    var t = (Store.get('write.intro-theme', {}) || {}).theme;
    return h('div', { class: 'theme-box' }, h('p', { class: 'model-sub', text: '自分のテーマ（はじめにで入力）' }),
      t ? h('p', { text: t }) : h('p', null, 'まだ入力されていません。', h('a', { href: '#/intro/intro-theme', text: 'はじめにで入力する' })));
  }

  function needPapers() {
    return h('p', { class: 'callout callout-caution' }, '先に、はじめにで論文を2本以上選んでください。', h('a', { href: '#/intro/intro-register', text: '論文を選ぶ' }));
  }

  /* ---------- C：論文の登録 ---------- */
  function renderPaperRegister(task, ctx) {
    var cfg = ctx.data.config;
    var st = Papers.state();
    var live = h('p', { class: 'quiz-summary', 'aria-live': 'polite' });
    function save() { Papers.save(st); }
    function selCount() { return Papers.all().filter(function (p) { return st.sel[p.id]; }).length; }

    function paperBlock(p) {
      var cid = 'sel-' + p.id;
      var selected = !!st.sel[p.id];
      var cb = h('input', { type: 'checkbox', id: cid, checked: selected, onchange: function () {
        if (cb.checked && selCount() >= cfg.maxPapers) {
          cb.checked = false;
          live.textContent = '選べる論文は合計' + cfg.maxPapers + '本までです。';
          return;
        }
        st.sel[p.id] = cb.checked; save(); ctx.rerender();
      } });
      var body = [];
      if (p.preset) {
        body.push(h('p', { class: 'biblio' }, h('span', { class: 'model-sub', text: '書誌情報（教員提供）：' }), p.citationAsProvided));
        if (p.summary) body.push(h('p', { class: 'summary' }, h('span', { class: 'model-sub', text: '要点：' }), p.summary));
        if (p.tags) body.push(h('p', { class: 'tags' }, h('span', { class: 'model-sub', text: '変数・方法：' }), (p.tags.vars || []).concat(p.tags.method || []).join('／')));
      } else {
        body.push(ownFields(p));
      }
      if (selected) {
        body.push(textField({ id: 'url-' + p.id, label: '閲覧先のリンク（論文のページのURL）', single: true, inputType: 'url', value: st.url[p.id], noCounter: true, required: true,
          help: 'Google Scholarで見つけた論文のページ（J-STAGEなど）のURLを貼り付けます。',
          onInput: function (v) { st.url[p.id] = v.trim(); save(); } }));
      }
      return h('article', { class: 'paper' + (selected ? ' is-selected' : '') },
        h('div', { class: 'paper-head' }, cb, h('label', { for: cid, class: 'paper-label' }, p.preset ? p.title : (p.title || '自分で探した論文（題名未入力）'),
          h('span', { class: 'paper-state', text: selected ? '　✓ 選択中' : '　選ぶ' }))),
        body);
    }

    function ownFields(p) {
      function upd(field, v) {
        st.own.forEach(function (o) { if (o.id === p.id) o[field] = field === 'authors' ? Citation.splitAuthors(v) : v; });
        save();
      }
      var f = function (field, label, o) {
        o = o || {};
        return textField({ id: p.id + '-' + field, label: label, single: !o.multi, rows: 3, noCounter: true, help: o.help, required: o.required,
          value: field === 'authors' ? (p.authors || []).join('\n') : p[field], inputmode: o.inputmode, onInput: function (v) { upd(field, v); } });
      };
      return h('div', { class: 'own-fields' },
        f('authors', '著者名（1行に1人）', { multi: true, required: true, help: '姓と名の間に空白を入れてください（例：林田 敏裕）。本文中の表記で姓を使います。' }),
        f('year', '発行年', { required: true, inputmode: 'numeric' }),
        f('title', '題名', { required: true }),
        f('journal', '雑誌名', { required: true }),
        f('volume', '巻', { required: true }),
        f('issue', '号（ない場合は空欄）'),
        f('pages', '頁（例：3-16）', { required: true }),
        h('button', { type: 'button', class: 'btn btn-danger', onclick: function () {
          if (!window.confirm('この論文の登録を削除しますか？（この論文の記録も表示されなくなります）')) return;
          st.own = st.own.filter(function (o) { return o.id !== p.id; });
          delete st.sel[p.id]; delete st.url[p.id]; delete st.reason[p.id];
          save(); ctx.rerender();
        } }, 'この論文を削除'));
    }

    var presets = Papers.data;
    var own = st.own;
    var canAdd = own.length < cfg.maxOwnPapers && selCount() < cfg.maxPapers;
    return h('div', null,
      h('p', { class: 'instruction', text: task.instruction }),
      h('p', { class: 'field-help', text: task.hint }),
      h('p', null, h('a', { href: 'https://scholar.google.co.jp/', target: '_blank', rel: 'noopener' }, 'Google Scholarを開く', h('span', { class: 'visually-hidden', text: '（新しいタブで開きます）' }))),
      h('p', { class: 'count-line', text: '選んだ論文：' + selCount() + '本（' + cfg.minPapers + '本以上、' + cfg.maxPapers + '本まで）' }),
      live,
      h('h4', { text: '教員指定の論文' }),
      presets.map(paperBlock),
      h('h4', { text: '自分で探した論文（発展・任意、最大' + cfg.maxOwnPapers + '本）' }),
      own.length ? own.map(function (o) { return paperBlock(Object.assign({ preset: false }, o)); }) : h('p', { class: 'field-help', text: 'まだありません。' }),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', disabled: !canAdd, onclick: function () {
        var id = 'o' + Date.now().toString(36);
        st.own.push({ id: id, authors: [], year: '', title: '', journal: '', volume: '', issue: '', pages: '' });
        st.sel[id] = true; save(); ctx.rerender('own-focus-' + id);
        setTimeout(function () { var el = document.getElementById(id + '-authors'); if (el) el.focus(); }, 0);
      } }, '自分で探した論文を追加')),
      !canAdd ? h('p', { class: 'field-help', text: '追加できるのは、自分で探した論文が' + cfg.maxOwnPapers + '本まで、合計' + cfg.maxPapers + '本までです。' }) : null);
  }

  /* ---------- C：論文を選んだ理由 ---------- */
  function renderPaperReason(task) {
    var sel = Papers.selected();
    var st = Papers.state();
    return h('div', null,
      h('p', { class: 'instruction', text: task.instruction }),
      themeBox(),
      sel.length ? sel.map(function (p) {
        return textField({ id: 'reason-' + p.id, label: Papers.label(p), value: st.reason[p.id], rows: 3, minChars: task.minChars, placeholder: task.placeholder,
          onInput: function (v) { var s = Papers.state(); s.reason[p.id] = v; Papers.save(s); } });
      }) : needPapers(),
      autosaveNote());
  }

  /* ---------- 記録（Step2） ---------- */
  function colMap(ctx) {
    var m = {};
    ctx.data.config.sheet.columns.forEach(function (c) { m[c.key] = c; });
    return m;
  }

  function recordFields(prefix, rec, ctx, onChange) {
    var cols = colMap(ctx);
    return Progress.RECORD_FIELDS.map(function (k) {
      return textField({ id: prefix + '-' + k, label: cols[k].col + '列　' + cols[k].label, help: cols[k].help, value: rec[k], rows: k === 'authorYear' || k === 'journal' ? 1 : 2, noCounter: true,
        onInput: function (v) { rec[k] = v; onChange(); } });
    });
  }

  function renderRecordCompare(task, ctx) {
    var rec = Store.get('s2.mock', null) || {};
    var cols = colMap(ctx);
    var model = ctx.step.mockRecord;
    return h('div', null,
      h('p', { class: 'instruction', text: task.instruction }),
      mockPaper(ctx.data.mock, {}),
      recordFields('mock', rec, ctx, function () { Store.set('s2.mock', rec); }),
      autosaveNote(),
      modelReveal(task, function () { return Progress.recordComplete(rec); }, function () {
        return modelBox('記入例（架空の模擬論文）', h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': '自分の記入と記入例の比較表' },
          h('table', { class: 'table' },
            h('caption', { text: '自分の記入と記入例の比較' }),
            h('thead', null, h('tr', null, h('th', { scope: 'col', text: '項目' }), h('th', { scope: 'col', text: '自分の記入' }), h('th', { scope: 'col', text: '記入例' }))),
            h('tbody', null, Progress.RECORD_FIELDS.map(function (k) {
              return h('tr', null, h('th', { scope: 'row', text: cols[k].label }), h('td', { text: rec[k] || '' }), h('td', { text: model[k] }));
            })))), task.checkPoints);
      }));
  }

  function rowText(rec) {
    return Progress.RECORD_FIELDS.map(function (k) { return (rec[k] || '').replace(/[\t\r\n]+/g, ' ').trim(); }).join('\t');
  }

  function renderRecordPapers(task, ctx) {
    var sel = Papers.selected();
    if (!sel.length) return h('div', null, h('p', { class: 'instruction', text: task.instruction }), needPapers());
    var recs = Store.get('s2.rec', null) || {};
    var firstOpen = null;
    return h('div', null,
      h('p', { class: 'instruction', text: task.instruction }),
      h('p', { class: 'field-help', text: task.hint }),
      sel.map(function (p) {
        var rec = recs[p.id] = recs[p.id] || {};
        var done = Progress.recordComplete(rec);
        var open = !done && !firstOpen; if (open) firstOpen = p.id;
        var status = h('span', { class: 'rec-status', text: done ? '✓ 全項目入力済み' : '入力中' });
        var copyStatus = h('p', { class: 'copy-status', 'aria-live': 'polite' });
        var fallbackHost = h('div');
        var names = p.surnames && p.surnames.length ? p.surnames : (p.authors || []).map(Citation.surnameOf);
        var form = h('div', { class: 'rec-form' });
        function drawForm() {
          form.textContent = '';
          append(form, recordFields('rec-' + p.id, rec, ctx, function () {
            Store.set('s2.rec', recs);
            status.textContent = Progress.recordComplete(rec) ? '✓ 全項目入力済み' : '入力中';
          }));
        }
        drawForm();
        return h('details', { class: 'rec-paper', open: open ? true : null },
          h('summary', null, Papers.label(p), '　', status),
          h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn-small', onclick: function () {
            rec.authorYear = Citation.inTextNarrative(names, p.year);
            rec.journal = p.journal || '';
            Store.set('s2.rec', recs); drawForm();
          } }, '著者（年号）と雑誌名を書誌情報から入れる')),
          form,
          h('div', { class: 'copy-row' },
            h('button', { type: 'button', class: 'btn btn-primary', onclick: function () { copyText(rowText(rec), copyStatus, fallbackHost); } }, '1行分をコピー'),
            h('p', { class: 'field-help', text: ctx.step.sheetGuide.copyButton.help + ' セル内の改行は、空白に置き換えてコピーされます。' }),
            copyStatus, fallbackHost));
      }));
  }

  function renderSampleCompare(task, ctx) {
    var cols = colMap(ctx);
    var sel = Papers.selected();
    var recs = Store.get('s2.rec', {}) || {};
    var model = ctx.step.mockRecord;
    return h('div', null,
      h('p', { class: 'instruction', text: task.instruction }),
      h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'サンプル行と自分の記録の比較表' },
        h('table', { class: 'table table-wide' },
          h('caption', { text: 'サンプル行（架空）と自分の記録' }),
          h('thead', null, h('tr', null, h('th', { scope: 'col', text: '' }), Progress.RECORD_FIELDS.map(function (k) { return h('th', { scope: 'col', text: cols[k].label }); }))),
          h('tbody', null,
            h('tr', { class: 'sample-row' }, h('th', { scope: 'row', text: 'サンプル（架空）' }), Progress.RECORD_FIELDS.map(function (k) { return h('td', { text: model[k] }); })),
            sel.map(function (p) {
              var r = recs[p.id] || {};
              return h('tr', null, h('th', { scope: 'row', text: Papers.label(p) }), Progress.RECORD_FIELDS.map(function (k) { return h('td', { text: r[k] || '（未入力）' }); }));
            })))),
      h('ul', null, task.checkPoints.map(function (c) { return h('li', { text: c }); })));
  }

  function renderConfirm(task) {
    var req = Widgets._tasks[task.requiresTask];
    var ready = !req || Progress.isTaskDone(req);
    var id = 'confirm-' + task.id;
    var val = !!Store.get('confirm.' + task.id, false);
    var cb = h('input', { type: 'checkbox', id: id, checked: val, disabled: !ready && !val, onchange: function (e) { Store.set('confirm.' + task.id, e.target.checked); } });
    var help = h('p', { class: 'field-help', text: '実論文の記録（2本以上）を入力すると、チェックできます。', hidden: ready ? true : null });
    /* 同じページで記録を入力し終えたら、すぐにチェックできるようにする */
    function onChange() {
      if (!cb.isConnected) { document.removeEventListener('store-change', onChange); return; }
      var ok = !req || Progress.isTaskDone(req);
      cb.disabled = !ok && !cb.checked;
      help.hidden = ok;
    }
    document.addEventListener('store-change', onChange);
    return h('div', null, h('div', { class: 'check-line' }, cb, h('label', { for: id, text: task.label })), help);
  }

  /* ---------- B：Step3 実論文での特定 ---------- */
  function renderReviewVariables(task, ctx) {
    var sel = Papers.selected();
    if (!sel.length) return h('div', null, h('p', { class: 'instruction', text: task.instruction }), needPapers());
    var recs = Store.get('s2.rec', null) || {};
    var rev = Store.get('s3.rev', null) || {};
    return h('div', null,
      h('p', { class: 'instruction', text: task.instruction }),
      h('p', { class: 'model-sub', text: '確認観点' }),
      h('ul', null, task.checkPoints.map(function (c) { return h('li', { text: c }); })),
      sel.map(function (p) {
        var rec = recs[p.id] = recs[p.id] || {};
        var cid = 'rev-' + p.id;
        return h('section', { class: 'paper' },
          h('h4', { text: Papers.label(p) }),
          h('dl', { class: 'ref-list' },
            h('dt', { text: '研究の目的（Step2の記録）' }), h('dd', { text: rec.purpose || '（未入力）' }),
            h('dt', { text: '結果（Step2の記録）' }), h('dd', { text: rec.result || '（未入力）' })),
          textField({ id: 'var-' + p.id, label: '従属変数と主な独立変数（着目する現象・概念）', value: rec.variables, rows: 2, noCounter: true,
            onInput: function (v) { rec.variables = v; Store.set('s2.rec', recs); } }),
          h('div', { class: 'check-line' },
            h('input', { type: 'checkbox', id: cid, checked: !!rev[p.id], onchange: function (e) { rev[p.id] = e.target.checked; Store.set('s3.rev', rev); } }),
            h('label', { for: cid, text: '確認観点に沿って見直した' })));
      }),
      autosaveNote());
  }

  /* ---------- C：先行研究マトリクス ---------- */
  function renderMatrix(task, ctx) {
    var sel = Papers.selected();
    if (!sel.length) return h('div', null, h('p', { class: 'instruction', text: task.instruction }), needPapers());
    var gapTypes = ctx.gapTypes;
    var m = Store.get('s4.matrix', null) || {};
    var live = h('p', { class: 'quiz-summary', 'aria-live': 'polite' });
    var tableHost = h('div');
    function save() { Store.set('s4.matrix', m); }
    function importFromStep2() {
      var recs = Store.get('s2.rec', {}) || {};
      var n = 0;
      sel.forEach(function (p) {
        var r = recs[p.id]; if (!r) return;
        var row = m[p.id] = m[p.id] || {};
        task.columns.forEach(function (c) {
          if (c.from && !row[c.key] && r[c.from]) { row[c.key] = r[c.from]; n++; }
        });
      });
      save(); ctx.rerender();
      setTimeout(function () { var l = document.getElementById('matrix-live'); if (l) l.textContent = n ? n + '個の空欄に、Step2の記録を入れました。自分の言葉で短く整えてください。' : '入れられる内容がありませんでした（空欄がないか、Step2の記録が未入力です）。'; }, 0);
    }
    live.id = 'matrix-live';
    return h('div', null,
      h('p', { class: 'instruction', text: task.instruction }),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', onclick: importFromStep2 }, 'Step2の記録から読み込む（空欄だけ）')),
      live,
      sel.map(function (p) {
        var row = m[p.id] = m[p.id] || {};
        return h('fieldset', { class: 'paper matrix-row' },
          h('legend', { text: Papers.label(p) }),
          task.columns.map(function (c) {
            if (c.inputType === 'multiSelect') {
              row.gapTypes = row.gapTypes || [];
              return h('fieldset', { class: 'field checks' }, h('legend', { class: 'field-label', text: c.label + '（複数可）' }),
                gapTypes.map(function (g, gi) {
                  var gid = 'gap-' + p.id + '-' + gi;
                  return h('div', { class: 'check-line' },
                    h('input', { type: 'checkbox', id: gid, checked: row.gapTypes.indexOf(g) >= 0, onchange: function (e) {
                      row.gapTypes = row.gapTypes.filter(function (x) { return x !== g; });
                      if (e.target.checked) row.gapTypes.push(g);
                      save();
                    } }), h('label', { for: gid, text: g }));
                }));
            }
            return textField({ id: 'mx-' + p.id + '-' + c.key, label: c.label, value: row[c.key], rows: 2, noCounter: true,
              onInput: function (v) { row[c.key] = v; save(); } });
          }));
      }),
      autosaveNote(),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', onclick: function () {
        tableHost.textContent = '';
        tableHost.appendChild(matrixTable(task, sel, m));
      } }, '一覧表で見る（最新の内容で表示）')),
      tableHost);
  }

  function matrixTable(task, sel, m) {
    return h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': '先行研究マトリクスの一覧表' },
      h('table', { class: 'table table-wide' },
        h('caption', { text: '先行研究マトリクス' }),
        h('thead', null, h('tr', null, h('th', { scope: 'col', text: '論文' }), task.columns.map(function (c) { return h('th', { scope: 'col', text: c.label }); }))),
        h('tbody', null, sel.map(function (p) {
          var row = m[p.id] || {};
          return h('tr', null, h('th', { scope: 'row', text: Papers.label(p) }), task.columns.map(function (c) {
            return h('td', { text: c.key === 'gapTypes' ? (row.gapTypes || []).join('、') : (row[c.key] || '') });
          }));
        }))));
  }

  /* ---------- C：自分の問い案 ---------- */
  function renderQuestions(task, ctx) {
    var items = Store.get('s4.own', null) || [];
    while (items.length < task.minItems) items.push({});
    var sel = Papers.selected();
    function save() { Store.set('s4.own', items); }
    return h('div', null,
      h('p', { class: 'instruction', text: task.instruction }),
      themeBox(),
      items.map(function (it, i) {
        var pid = 'q' + i + '-paper', gid = 'q' + i + '-gap';
        return h('fieldset', { class: 'paper' },
          h('legend', { text: '問い案' + (i + 1) }),
          textField({ id: 'q' + i + '-question', label: '問い', value: it.question, rows: 2, minChars: 15, onInput: function (v) { it.question = v; save(); } }),
          h('div', { class: 'field' }, h('label', { for: pid, class: 'field-label', text: '対応する先行研究' }),
            sel.length ? h('select', { id: pid, onchange: function (e) { it.paper = e.target.value; save(); } },
              h('option', { value: '', text: '選んでください' }),
              sel.map(function (p) { return h('option', { value: p.id, text: Papers.label(p), selected: it.paper === p.id }); })) : needPapers()),
          h('div', { class: 'field' }, h('label', { for: gid, class: 'field-label', text: '課題の種類' }),
            h('select', { id: gid, onchange: function (e) { it.gapType = e.target.value; save(); } },
              h('option', { value: '', text: '選んでください' }),
              ctx.gapTypes.map(function (g) { return h('option', { value: g, text: g, selected: it.gapType === g }); }))),
          textField({ id: 'q' + i + '-gapnote', label: 'その課題の内容', value: it.gapNote, rows: 2, minChars: 10, onInput: function (v) { it.gapNote = v; save(); } }),
          items.length > task.minItems ? h('button', { type: 'button', class: 'btn btn-danger', onclick: function () {
            if (!window.confirm('問い案' + (i + 1) + 'を削除しますか？')) return;
            items.splice(i, 1); save(); ctx.rerender();
          } }, 'この問い案を削除') : null);
      }),
      items.length < task.maxItems ? h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', onclick: function () {
        items.push({}); save(); ctx.rerender();
      } }, '問い案を追加（3個まで）')) : null,
      autosaveNote());
  }

  /* ---------- C：書式ビルダー ---------- */
  function prefillEntry(p) {
    var authors = (p.authors || []).map(function (a, i) {
      var s = p.surnames && p.surnames[i];
      return s && a.indexOf(s) === 0 && a.length > s.length ? s + ' ' + a.slice(s.length) : a;
    });
    return { kind: 'journal', authors: authors.join('\n'), reading: p.readings || '', year: p.year || '',
      title: p.titleForList || p.title || '', journal: p.journal || '', volume: p.volume || '', issue: p.issue || '', pages: p.pages || '' };
  }

  function builderEntries(task) {
    var b = Store.get('s5.biblio', {}) || {};
    return Papers.selected().map(function (p) { return { paper: p, entry: b[p.id] }; }).filter(function (x) { return x.entry; });
  }

  function formattedList(task) {
    return Citation.sortList(builderEntries(task).map(function (x) { return Citation.format(x.entry); }));
  }

  function renderBuilder(task, ctx) {
    var sel = Papers.selected();
    if (!sel.length) return h('div', null, h('p', { class: 'instruction', text: task.instruction }), needPapers());
    var b = Store.get('s5.biblio', null) || {};
    var changed = false;
    sel.forEach(function (p) { if (!b[p.id]) { b[p.id] = prefillEntry(p); changed = true; } });
    if (changed) Store.set('s5.biblio', b);
    var listHost = h('div', { class: 'biblio-list-host' });
    var copyStatus = h('p', { class: 'copy-status', 'aria-live': 'polite' });
    var fallbackHost = h('div');
    function drawList() {
      listHost.textContent = '';
      var list = formattedList(task);
      append(listHost, [
        h('ol', { class: 'biblio-list', 'aria-label': '引用文献一覧（並べ替え済み）' }, list.map(function (f) { return h('li', { text: f.list }); })),
        list.some(function (f) { return !f.hasReading; }) ? h('p', { class: 'callout callout-caution', text: '読み（ひらがな）が空欄の文献があります。並び順が正しくないことがあります。' }) : null
      ]);
    }
    function entryBlock(p) {
      var e = b[p.id];
      var prev = h('div', { class: 'preview-box', 'aria-live': 'polite' });
      var fieldsHost = h('div');
      function drawPreview() {
        var f = Citation.format(e);
        var ok = Citation.entryComplete(e, task);
        prev.textContent = '';
        append(prev, [
          h('p', { class: 'model-sub', text: 'プレビュー' + (ok ? '' : '（未入力の必須項目があります）') }),
          h('p', null, h('span', { class: 'pv-label', text: '一覧：' }), h('span', { class: 'hanging', text: f.list })),
          f.narrative ? h('p', null, h('span', { class: 'pv-label', text: '本文中：' }), f.narrative + 'では…／…と報告されている' + f.paren + '。') : null
        ]);
        drawList();
      }
      function drawFields() {
        fieldsHost.textContent = '';
        var kind = task.kinds.filter(function (k) { return k.id === (e.kind || 'journal'); })[0];
        kind.fields.forEach(function (fk) {
          var multi = fk === 'authors';
          fieldsHost.appendChild(textField({ id: 'b-' + p.id + '-' + fk, label: task.fieldLabels[fk], single: !multi, rows: 3, noCounter: true,
            required: kind.required.indexOf(fk) >= 0, value: e[fk],
            help: fk === 'authors' ? (kind.id === 'journalEn' ? '例：Seikei, T.（姓, 名の頭文字）' : '姓と名の間に空白を入れてください（例：林田 敏裕）') : null,
            onInput: function (v) { e[fk] = v; Store.set('s5.biblio', b); drawPreview(); } }));
        });
      }
      var kid = 'b-' + p.id + '-kind';
      var kindSel = h('select', { id: kid, onchange: function () { e.kind = kindSel.value; Store.set('s5.biblio', b); drawFields(); drawPreview(); } },
        task.kinds.map(function (k) { return h('option', { value: k.id, text: k.label, selected: (e.kind || 'journal') === k.id }); }));
      drawFields(); drawPreview();
      return h('fieldset', { class: 'paper' }, h('legend', { text: Papers.label(p) }),
        p.pagesNote ? h('p', { class: 'field-help', text: p.pagesNote }) : null,
        h('div', { class: 'field' }, h('label', { for: kid, class: 'field-label', text: '文献の種類' }), kindSel),
        fieldsHost, prev);
    }
    var blocks = sel.map(entryBlock);
    return h('div', null,
      h('p', { class: 'instruction', text: task.instruction }),
      callout('caution', 'ビルダーは整形の補助です', h('p', { text: task.caution })),
      blocks,
      h('section', { class: 'biblio-final' },
        h('h4', { text: '自分の引用文献一覧' }),
        h('p', { class: 'field-help', text: task.sortNote }),
        listHost,
        h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: function () {
          copyText(formattedList(task).map(function (f) { return f.list; }).join('\n'), copyStatus, fallbackHost);
        } }, '引用文献一覧をコピー')),
        copyStatus, fallbackHost),
      autosaveNote());
  }

  /* ---------- B：Google Scholar表記の書き換え ---------- */
  function renderConvert(task) {
    var key = 'write.' + task.id;
    var st = Store.get(key, null) || {};
    return h('div', null,
      h('p', { class: 'instruction', text: task.instruction }),
      task.items.map(function (it, i) {
        var host = h('div', { 'aria-live': 'polite' });
        var msg = h('p', { class: 'field-help' });
        function show() {
          if (count(st['a' + i]) < 10) { msg.textContent = '先に書き換えた文を書いてください。'; return; }
          msg.textContent = '';
          st['shown' + i] = true; Store.set(key, st); Store.set('shown.' + task.id, true);
          host.textContent = '';
          host.appendChild(modelBox('模範', h('div', null, h('p', { class: 'hanging', text: it.model }),
            h('p', { class: 'model-sub', text: '直すポイント' }), h('ul', null, it.points.map(function (pt) { return h('li', { text: pt }); })))));
        }
        var el = h('section', { class: 'paper' },
          h('h4', { text: '書き換え' + (i + 1) }),
          h('p', { class: 'model-sub', text: '元の表記（APA風）' }),
          h('p', { class: 'source-text', text: it.source }),
          textField({ id: task.id + '-a' + i, label: '大学の方式に書き換えた文', value: st['a' + i], rows: 3, noCounter: true,
            onInput: function (v) { st['a' + i] = v; Store.set(key, st); } }),
          h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: show }, '模範を見る')),
          msg, host);
        if (st['shown' + i]) show();
        return el;
      }),
      h('p', { class: 'field-help', text: task.readNote }),
      autosaveNote());
  }

  /* ---------- Step6 ---------- */
  function partsText() {
    var parts = Store.get('s6.parts', {}) || {};
    return ['p1', 'p2', 'p3', 'p4'].map(function (k) { return (parts[k] || '').trim(); }).filter(Boolean).join('');
  }

  function renderParts(task, ctx) {
    var step = ctx.step;
    var parts = Store.get('s6.parts', null) || {};
    var lim = ctx.data.config.wordLimits.final;
    var full = h('p', { class: 'full-text' });
    var fullCount = h('p', { class: 'counter', 'aria-live': 'polite' });
    function upd() {
      var t = partsText();
      full.textContent = t || '（まだ入力されていません）';
      var n = count(t);
      var judge = n < lim.min ? '目安より少なめです' : n > lim.max ? '目安より多めです' : '目安の範囲内です';
      fullCount.textContent = '全体：' + n + '字（目安' + lim.min + '〜' + lim.max + '字）　' + judge;
    }
    upd();
    return h('div', null,
      step.parts.map(function (pt) {
        return h('div', { class: 'part' },
          textField({ id: 's6-' + pt.id, label: pt.label, help: pt.help, value: parts[pt.id], rows: 5, minChars: pt.minChars, required: true,
            onInput: function (v) { parts[pt.id] = v; Store.set('s6.parts', parts); upd(); } }),
          referBox(pt.refer, ctx));
      }),
      h('p', { class: 'field-help', text: ctx.data.config.wordLimits.countRule }),
      h('section', { class: 'preview-box' }, h('h4', { text: '全文の確認' }), full, fullCount),
      autosaveNote());
  }

  function referBox(refer, ctx) {
    var sel = Papers.selected();
    var content;
    if (refer === 'intro-reason') {
      var rs = Papers.state().reason;
      content = h('dl', { class: 'ref-list' }, sel.map(function (p) { return [h('dt', { text: Papers.label(p) }), h('dd', { text: rs[p.id] || '（未入力）' })]; }));
    } else if (refer === 's4-matrix') {
      var m = Store.get('s4.matrix', {}) || {};
      content = h('dl', { class: 'ref-list' }, sel.map(function (p) {
        var r = m[p.id] || {};
        return [h('dt', { text: Papers.label(p) }), h('dd', null, '分かったこと：' + (r.found || '（未入力）'), h('br'), '課題：' + ((r.gapTypes || []).join('、') || '（未選択）') + '　' + (r.gapNote || ''))];
      }));
    } else if (refer === 's4-own') {
      var items = Store.get('s4.own', []) || [];
      content = h('ul', null, items.filter(function (it) { return it.question; }).map(function (it) { return h('li', { text: it.question + (it.gapType ? '（' + it.gapType + '）' : '') }); }));
    }
    return content ? h('details', { class: 'refer' }, h('summary', null, 'これまでの記録を見る'), content) : null;
  }

  function renderExamples(task, ctx) {
    var ex = ctx.step.examples;
    return h('div', null,
      h('p', { class: 'field-help' }, fictionalBadge(), ' ', ex.note),
      ex.items.map(function (it) {
        return h('section', { class: 'example' },
          h('h4', { text: it.point }),
          h('div', { class: 'example-pair' },
            h('div', { class: 'ex-good' }, h('p', { class: 'ex-label', text: '✓ よい例' }), h('p', { text: it.good })),
            h('div', { class: 'ex-weak' }, h('p', { class: 'ex-label', text: '△ 足りない例' }), h('p', { text: it.weak }))),
          h('p', { class: 'field-help', text: it.why }));
      }));
  }

  function renderChecklist(task, ctx) {
    var step = ctx.step;
    var st = Store.get('s6.check', null) || {};
    var cc = step.citeCheck;
    var detectedHost = h('div');
    function drawDetect() {
      detectedHost.textContent = '';
      var text = partsText();
      var found = {};
      var re1 = /([一-龥ぁ-んァ-ヶーA-Za-z・&.\s]{1,20}?(?:ほか)?)（(\d{4}[a-z]?)(?:：[\d-]+)?）/g;
      var re2 = /（([^（）]{1,30}?)\s(\d{4}[a-z]?)(?:：[\d-]+)?）/g;
      var mm;
      while ((mm = re1.exec(text))) found[mm[1].replace(/^.*[、。は「」が]/, '').trim() + '（' + mm[2] + '）'] = true;
      while ((mm = re2.exec(text))) found['（' + mm[1].trim() + ' ' + mm[2] + '）'] = true;
      var list = formattedList(Widgets._tasks['s5-builder']);
      append(detectedHost, h('div', { class: 'cite-compare' },
        h('div', null, h('p', { class: 'model-sub', text: '文章中の（著者 年）らしい表記' }),
          Object.keys(found).length ? h('ul', null, Object.keys(found).map(function (k) { return h('li', { text: k }); })) : h('p', { text: '見つかりませんでした。' })),
        h('div', null, h('p', { class: 'model-sub', text: 'Step5の引用文献一覧（本文中の表記）' }),
          list.length ? h('ul', null, list.map(function (f) { return h('li', { text: (f.narrative || '') + '　' + f.list }); })) : h('p', null, 'まだ作成されていません。', h('a', { href: '#/step5/s5-builder', text: 'Step5で作る' })))));
    }
    drawDetect();
    var cid = 'cite-confirm';
    return h('div', null,
      h('fieldset', { class: 'checks' }, h('legend', { class: 'field-label', text: '評価の観点（自己チェック）' }),
        step.checklist.map(function (c, i) {
          var id = 's6-check-' + i;
          return h('div', { class: 'check-line' },
            h('input', { type: 'checkbox', id: id, checked: !!st[i], onchange: function (e) { st[i] = e.target.checked; Store.set('s6.check', st); } }),
            h('label', { for: id, text: c }));
        })),
      h('h4', { text: cc.heading }),
      h('p', { class: 'instruction', text: cc.instruction }),
      h('p', { class: 'field-help', text: cc.autoDetectNote }),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', onclick: drawDetect }, '最新の文章で調べ直す')),
      detectedHost,
      h('div', { class: 'check-line' },
        h('input', { type: 'checkbox', id: cid, checked: !!Store.get('s6.citeCheck', false), onchange: function (e) { Store.set('s6.citeCheck', e.target.checked); } }),
        h('label', { for: cid, text: cc.confirmLabel })));
  }

  /* ---------- 提出用テキスト・全回答テキスト ---------- */
  function matrixText(data) {
    var task = Widgets._tasks['s4-matrix'];
    var m = Store.get('s4.matrix', {}) || {};
    return Papers.selected().map(function (p, i) {
      var r = m[p.id] || {};
      return (i + 1) + '. ' + Papers.label(p) + '\n' + task.columns.map(function (c) {
        var v = c.key === 'gapTypes' ? (r.gapTypes || []).join('、') : (r[c.key] || '');
        return '　' + c.label + '：' + (v || '（未入力）').replace(/\s*\n\s*/g, ' ');
      }).join('\n');
    }).join('\n\n');
  }

  function buildSubmitText(data) {
    var theme = (Store.get('write.intro-theme', {}) || {}).theme || '（未入力）';
    var body = partsText();
    var list = formattedList(Widgets._tasks['s5-builder']).map(function (f) { return f.list; }).join('\n');
    var line = '────────────────';
    return [
      '【自分のテーマ】', theme.trim(), line,
      '【研究の方向性】（' + count(body) + '字）', body || '（未入力）', line,
      '【引用文献一覧】', list || '（未作成）', line,
      '【先行研究マトリクス】', matrixText(data) || '（未入力）'
    ].join('\n');
  }

  function buildAllText(data) {
    var out = [];
    var line = '────────────────';
    out.push('先行研究のはじめ方　全回答（' + new Date().toLocaleString('ja-JP') + '）', line);
    out.push('【自分のテーマ】', (Store.get('write.intro-theme', {}) || {}).theme || '（未入力）', line);
    var st = Papers.state();
    out.push('【選んだ論文と理由】');
    Papers.selected().forEach(function (p) { out.push('・' + Papers.label(p), '　リンク：' + (st.url[p.id] || '（未入力）'), '　理由：' + (st.reason[p.id] || '（未入力）')); });
    out.push(line);
    var cols = {}; data.config.sheet.columns.forEach(function (c) { cols[c.key] = c.label; });
    var mock = Store.get('s2.mock', null);
    if (mock) { out.push('【模擬論文の記録（Step2）】'); Progress.RECORD_FIELDS.forEach(function (k) { out.push('　' + cols[k] + '：' + (mock[k] || '')); }); out.push(line); }
    var recs = Store.get('s2.rec', {}) || {};
    out.push('【論文の記録（Step2）】');
    Papers.selected().forEach(function (p) {
      var r = recs[p.id] || {};
      out.push('■ ' + Papers.label(p));
      Progress.RECORD_FIELDS.forEach(function (k) { out.push('　' + cols[k] + '：' + (r[k] || '（未入力）')); });
    });
    out.push(line);
    data.steps.forEach(function (s) {
      s.tasks.forEach(function (t) {
        if (['write', 'template', 'compare', 'dictRead', 'convertCompare'].indexOf(t.type) < 0 || t.id === 'intro-theme') return;
        var w = Store.get('write.' + t.id, null);
        if (!w) return;
        out.push('【' + s.title + '　' + t.title + '】');
        Object.keys(w).forEach(function (k) { if (!/^shown/.test(k)) out.push('　' + w[k]); });
      });
    });
    out.push(line, '【先行研究マトリクス（Step4）】', matrixText(data), line);
    out.push('【自分の問い案（Step4）】');
    (Store.get('s4.own', []) || []).forEach(function (it, i) {
      var p = it.paper ? Papers.byId(it.paper) : null;
      out.push((i + 1) + '. ' + (it.question || ''), '　対応：' + (p ? Papers.label(p) : '') + '　' + (it.gapType || '') + '　' + (it.gapNote || ''));
    });
    out.push(line, '【引用文献一覧（Step5）】', formattedList(Widgets._tasks['s5-builder']).map(function (f) { return f.list; }).join('\n'), line);
    out.push('【研究の方向性（Step6）】', partsText());
    return out.join('\n');
  }

  /* ---------- 振り分け ---------- */
  var RENDER = {
    choice: renderChoice, classify: renderClassify, sort: renderSort,
    write: renderWrite, template: renderTemplate, compare: renderCompare, dictRead: renderDictRead,
    paperRegister: renderPaperRegister, paperReason: renderPaperReason,
    recordCompare: renderRecordCompare, recordPapers: renderRecordPapers, sampleCompare: renderSampleCompare, confirm: renderConfirm,
    reviewVariables: renderReviewVariables, matrix: renderMatrix, questions: renderQuestions,
    builder: renderBuilder, convertCompare: renderConvert,
    parts: renderParts, examples: renderExamples, checklist: renderChecklist
  };

  var Widgets = {
    _tasks: {},
    h: h, append: append, linkify: linkify, callout: callout, badge: badge, fictionalBadge: fictionalBadge,
    termsList: termsList, mockPaper: mockPaper, copyText: copyText, updateStatus: updateStatus,
    buildSubmitText: buildSubmitText, buildAllText: buildAllText, count: count,
    registerTasks: function (steps) {
      steps.forEach(function (s) { s.tasks.forEach(function (t) { Widgets._tasks[t.id] = t; }); });
    },
    renderTask: function (task, ctx, num) {
      var fn = RENDER[task.type];
      var sec = h('section', { class: 'task', id: task.id, 'aria-labelledby': 'h-' + task.id, tabindex: '-1' },
        taskHeader(task, num),
        fn ? fn(task, ctx) : h('p', { text: '（この課題は表示できません）' }));
      updateStatus(sec);
      return sec;
    }
  };

  window.Widgets = Widgets;
})();
