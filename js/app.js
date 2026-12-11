/* ルーター・画面の組み立て */
(function () {
  'use strict';

  var h = Widgets.h, append = Widgets.append;
  var DATA = null;
  var currentRoute = null;

  var FILES = ['config', 'papers', 'mock-paper', 'intro', 'step1', 'step2', 'step3', 'step4', 'step5', 'step6', 'about'];

  function loadAll() {
    return Promise.all(FILES.map(function (f) {
      return fetch('data/' + f + '.json', { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error(f + '.json: ' + r.status);
        return r.json();
      });
    })).then(function (arr) {
      var d = {};
      FILES.forEach(function (f, i) { d[f] = arr[i]; });
      return {
        config: d.config, papers: d.papers, mock: d['mock-paper'], about: d.about,
        steps: [d.intro, d.step1, d.step2, d.step3, d.step4, d.step5, d.step6]
      };
    });
  }

  function stepById(id) { return DATA.steps.filter(function (s) { return s.id === id; })[0]; }
  function navTitle(s) { return s.id === 'intro' ? 'はじめに' : s.title + '　' + s.heading.replace(/（.*?）$/, ''); }

  /* ---------- 共通部分 ---------- */
  function updateProgress() {
    var o = Progress.overall();
    var bar = document.getElementById('progress-bar');
    var txt = document.getElementById('progress-text');
    if (!bar) return;
    bar.value = o.percent;
    var left = o.total - o.done;
    txt.textContent = '全体の進捗 ' + o.percent + '%（' + (left ? 'あと' + left + '課題' : 'すべての必須課題が保存済み') + '）';
    renderNav();
    Widgets.updateStatus(document);
    var stEl = document.querySelector('[data-step-status]');
    if (stEl) {
      var s = stepById(stEl.getAttribute('data-step-status'));
      if (s) setStepStatus(stEl, s);
    }
  }

  function setStepStatus(el, s) {
    var st = Progress.stepStatus(s);
    el.className = 'step-status st-' + st.code;
    el.textContent = st.icon + ' ' + st.label + '（必須課題 ' + st.done + '/' + st.total + '）';
  }

  function renderNav() {
    var nav = document.getElementById('nav-list');
    if (!nav) return;
    nav.textContent = '';
    var page = (currentRoute || {}).page;
    function item(href, label, statusObj, key) {
      var a = h('a', { href: href, 'aria-current': page === key ? 'page' : null },
        h('span', { class: 'nav-label', text: label }),
        statusObj ? h('span', { class: 'nav-status st-' + statusObj.code, text: statusObj.icon + ' ' + statusObj.label }) : null);
      return h('li', null, a);
    }
    nav.appendChild(item('#/', 'トップ（5日間の進め方）', null, 'top'));
    DATA.steps.forEach(function (s) { nav.appendChild(item('#/' + s.id, navTitle(s), Progress.stepStatus(s), s.id)); });
    nav.appendChild(item('#/backup', 'バックアップとリセット', null, 'backup'));
    nav.appendChild(item('#/about', 'このサイトについて', null, 'about'));
  }

  function storageWarning() {
    var host = document.getElementById('storage-warning');
    if (!host) return;
    host.textContent = '';
    if (!Store.isOk()) {
      host.appendChild(Widgets.callout('error', 'この環境では保存されません',
        h('p', null, '内容をコピーして別に保管してください（', h('a', { href: '#/backup', text: '全回答のコピー' }), '）。プライベートブラウズを使っている場合は、通常のウィンドウで開き直してください。')));
    }
  }

  /* ---------- 解説パネル ---------- */
  function renderTable(t, caption) {
    return h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': caption || '表' },
      h('table', { class: 'table' },
        caption ? h('caption', { text: caption }) : null,
        h('thead', null, h('tr', null, t.head.map(function (c) { return h('th', { scope: 'col', text: c }); }))),
        h('tbody', null, t.rows.map(function (r) {
          return h('tr', null, r.map(function (c, i) { return i === 0 ? h('th', { scope: 'row', text: c }) : h('td', { text: c }); }));
        }))));
  }

  function renderPanel(p, step) {
    var inner = [
      h('h3', { text: p.heading }),
      (p.body || []).map(function (b) { return h('p', null, Widgets.linkify(b)); }),
      p.list ? (p.id === 'dictionary' ? h('ol', { class: 'order-list' }, p.list.map(function (x) { return h('li', { text: x }); }))
        : h('ul', null, p.list.map(function (x) { return h('li', null, Widgets.linkify(x)); }))) : null,
      p.table ? renderTable(p.table, p.heading) : null,
      p.columnsFromConfig ? renderTable({ head: ['列', '列名', '説明'], rows: DATA.config.sheet.columns.map(function (c) { return [c.col, c.label, c.help]; }) }, '記録用シートの列') : null,
      p.examples ? h('ul', { class: 'cite-examples' }, p.examples.map(function (x) { return h('li', { text: x }); })) : null,
      p.pageRule ? [h('h4', { text: p.pageRule.heading }), h('ul', null, p.pageRule.list.map(function (x) { return h('li', { text: x }); }))] : null,
      p.formats ? renderTable({ head: ['種類', '書き方'], rows: p.formats.map(function (f) { return [f.kind, f.format]; }) }, '引用文献一覧の書き方') : null,
      p.rules ? h('ul', null, p.rules.map(function (x) { return h('li', { text: x }); })) : null,
      p.after ? h('p', { text: p.after }) : null,
      p.terms ? Widgets.termsList(p.terms) : null,
      p.note ? h('p', { class: 'note' }, h('strong', { text: '補足：' }), p.note) : null
    ];
    if (p.kind === 'caution') {
      return h('section', { class: 'panel callout callout-caution', id: 'panel-' + step.id + '-' + p.id }, inner);
    }
    return h('section', { class: 'panel', id: 'panel-' + step.id + '-' + p.id }, inner);
  }

  /* Step2 シートの使い方 */
  function renderSheetGuide(g, step) {
    var cols = DATA.config.sheet.columns;
    var letters = cols.map(function (c) { return c.col; });
    var sample = step.mockRecord;
    var fig = h('figure', { class: 'sheet-figure' },
      h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'シートの画面イメージ（架空）' },
        h('table', { class: 'sheet-mock' },
          h('thead', null, h('tr', null, h('th', { scope: 'col', 'aria-label': '行番号' }), letters.map(function (l) { return h('th', { scope: 'col', text: l }); }))),
          h('tbody', null,
            h('tr', { class: 'sheet-head' }, h('th', { scope: 'row', text: '1' }), cols.map(function (c) { return h('td', { text: c.label }); })),
            h('tr', null, h('th', { scope: 'row', text: '2' }), cols.map(function (c) { return h('td', { text: c.key === 'no' ? '1' : sample[c.key] }); }))))),
      h('figcaption', null, Widgets.fictionalBadge(), ' ', g.screenImage.caption));
    /* 教員が置いた実際の画面の画像（あるときだけ表示。記入例の図はそのまま残す） */
    var shotHost = h('div');
    var img = new Image();
    img.onload = function () {
      append(shotHost, h('figure', { class: 'sheet-figure' },
        h('a', { href: g.screenImage.imageSrc, target: '_blank', rel: 'noopener' },
          h('img', { src: g.screenImage.imageSrc, alt: g.screenImage.imageAlt, class: 'sheet-img' })),
        h('figcaption', { text: g.screenImage.imageCaption + '（画像を押すと原寸で開きます）' })));
    };
    img.src = g.screenImage.imageSrc;

    var sc = g.shortcuts;
    return h('section', { class: 'panel', id: 'sheet-guide' },
      h('h3', { text: g.heading }),
      h('ul', null, g.open.map(function (x) { return h('li', { text: x }); })),
      Widgets.callout('caution', '元のシートを編集しない', h('p', { text: g.caution })),
      h('h4', { text: '画面イメージ' }), shotHost, fig,
      h('h4', { text: '使い方の例' }),
      h('dl', { class: 'terms' }, g.tips.map(function (t) { return [h('dt', { text: t.title }), h('dd', { text: t.body })]; })),
      h('h4', { text: sc.heading }),
      h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': sc.heading },
        h('table', { class: 'table' },
          h('caption', { text: sc.heading + '（Windows／Mac）' }),
          h('thead', null, h('tr', null, h('th', { scope: 'col', text: '操作' }), h('th', { scope: 'col', text: 'Windows' }), h('th', { scope: 'col', text: 'Mac' }))),
          h('tbody', null, sc.rows.map(function (r) {
            return h('tr', null, h('th', { scope: 'row', text: r.action }), h('td', null, h('kbd', { text: r.win })), h('td', null, h('kbd', { text: r.mac })));
          })))),
      h('p', { class: 'field-help' }, sc.sourceNote + '：',
        sc.sources.map(function (s, i) { return [i ? '／' : '', h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.label, h('span', { class: 'visually-hidden', text: '（新しいタブで開きます）' }))]; })));
  }

  /* ---------- ページ ---------- */
  function ctxFor(step) {
    return {
      data: DATA, step: step,
      gapTypes: stepById('step4').tasks.filter(function (t) { return t.id === 's4-type'; })[0].categories,
      rerender: function () { rerender(); }
    };
  }

  function renderStep(step, main) {
    var idx = DATA.steps.indexOf(step);
    var ctx = ctxFor(step);
    var statusEl = h('p', { 'data-step-status': step.id });
    setStepStatus(statusEl, step);
    var needPapers = ['step2', 'step3', 'step4', 'step6'].indexOf(step.id) >= 0 && Papers.selected().length < DATA.config.minPapers;
    var reqTitles = Progress.requiredTasks(step).map(function (t) { return t.title; });

    append(main, [
      h('h1', { id: 'page-title', tabindex: '-1' }, step.id === 'intro' ? step.heading : step.title + '　' + step.heading),
      statusEl,
      step.independent ? h('p', { class: 'note', text: 'このステップは、他のステップと独立して、いつでも取り組めます。' }) : null,
      needPapers ? Widgets.callout('caution', '論文がまだ選ばれていません',
        h('p', null, 'このステップでは、はじめにで選んだ論文（2本以上）を使います。', h('a', { href: '#/intro/intro-register', text: 'はじめにで論文を選ぶ' }))) : null,
      step.notices ? h('section', { class: 'notices', 'aria-label': '注意事項' }, step.notices.map(function (n) {
        return Widgets.callout('caution', n.title, h('p', { text: n.body }));
      })) : null,
      h('section', { class: 'objectives' }, h('h2', { text: '学習目標' }),
        h('ul', null, step.objectives.map(function (o) { return h('li', { text: o }); }))),
      h('h2', { text: '解説' }),
      step.panels.map(function (p) { return renderPanel(p, step); }),
      step.sheetGuide ? renderSheetGuide(step.sheetGuide, step) : null,
      step.id === 'step1' ? Widgets.mockPaper(DATA.mock, { title: '模擬論文（架空）を開く' }) : null,
      h('h2', { text: '課題' }),
      h('p', { class: 'field-help', text: '完了条件：必須課題（' + reqTitles.join('、') + '）がすべて「✓ 保存済み」になると、このステップは完了です。' }),
      step.tasks.map(function (t, i) {
        var c = ctx;
        if (t.showMockPaper) {
          return [Widgets.mockPaper(DATA.mock, { open: true, title: '模擬論文（架空）：クイズを解きながら見てください' }), Widgets.renderTask(t, c, i + 1)];
        }
        return Widgets.renderTask(t, c, i + 1);
      }),
      step.submit ? renderSubmit(step) : null,
      step.selfCheck ? renderSelfCheck(step) : null,
      h('nav', { class: 'pager', 'aria-label': 'ステップの移動' },
        idx > 0 ? h('a', { class: 'btn', href: '#/' + DATA.steps[idx - 1].id }, '← 前へ：' + navTitle(DATA.steps[idx - 1])) : h('a', { class: 'btn', href: '#/' }, '← トップへ'),
        idx < DATA.steps.length - 1 ? h('a', { class: 'btn btn-primary', href: '#/' + DATA.steps[idx + 1].id }, '次へ：' + navTitle(DATA.steps[idx + 1]) + ' →') : null)
    ]);
  }

  function renderSelfCheck(step) {
    var key = 'selfcheck.' + step.id;
    var st = Store.get(key, null) || {};
    return h('section', { class: 'selfcheck' },
      h('h2', { text: '自己チェック' }),
      h('fieldset', { class: 'checks' }, h('legend', { class: 'visually-hidden', text: '自己チェック' }),
        step.selfCheck.map(function (c, i) {
          var id = key + '-' + i;
          return h('div', { class: 'check-line' },
            h('input', { type: 'checkbox', id: id, checked: !!st[i], onchange: function (e) { st[i] = e.target.checked; Store.set(key, st); } }),
            h('label', { for: id, text: c }));
        })),
      h('p', { class: 'field-help', text: '自己チェックは記録用です。進捗の判定には使いません。' }));
  }

  function renderSubmit(step) {
    var s = step.submit;
    var status = h('p', { class: 'copy-status', 'aria-live': 'polite' });
    var fallbackHost = h('div');
    var after = h('div', { 'aria-live': 'polite' });
    var previewHost = h('div');
    return h('section', { class: 'submit', id: 'submit' },
      h('h2', { text: s.heading }),
      s.body.map(function (b) { return h('p', { text: b }); }),
      h('ol', null, s.contents.map(function (c) { return h('li', { text: c }); })),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn btn-primary btn-large', onclick: function () {
          var text = Widgets.buildSubmitText(DATA);
          Widgets.copyText(text, status, fallbackHost);
          after.textContent = '';
          after.appendChild(h('p', { class: 'callout callout-ok', text: s.afterCopy }));
        } }, s.buttonLabel),
        h('button', { type: 'button', class: 'btn', onclick: function () {
          previewHost.textContent = '';
          var ta = h('textarea', { rows: 14, readonly: true, 'aria-label': '提出用テキストの確認', class: 'copy-fallback' });
          ta.value = Widgets.buildSubmitText(DATA);
          previewHost.appendChild(ta);
        } }, '内容を確認する')),
      status, fallbackHost, after, previewHost,
      h('p', { text: DATA.config.submitGuide }),
      Widgets.callout('caution', '提出を忘れずに', h('p', { text: s.finalNotice })));
  }

  function todayGuide() {
    var sd = DATA.config.startDate;
    if (!sd || !/^\d{4}-\d{2}-\d{2}$/.test(sd)) return null;
    var start = new Date(sd + 'T00:00:00');
    var now = new Date(); now.setHours(0, 0, 0, 0);
    var day = Math.floor((now - start) / 86400000) + 1;
    var sch = DATA.config.schedule;
    if (day < 1) return h('p', { class: 'today', text: '宿題は' + sd + 'から始まります。' });
    if (day > sch.length) return h('p', { class: 'today', text: '5日間の期間が過ぎました。提出用テキストの貼り付けを確認しましょう。' });
    var d = sch[day - 1];
    return h('div', { class: 'today' }, h('p', { class: 'model-sub', text: '今日の目安（' + day + '日目）' }),
      h('p', null, d.title + '（' + d.minutes + '）　', d.routes.map(function (r) { return h('a', { href: '#/' + r, class: 'btn btn-small', text: navTitle(stepById(r)) + 'へ' }); })));
  }

  function renderTop(main) {
    var cfg = DATA.config;
    append(main, [
      h('h1', { id: 'page-title', tabindex: '-1' }, cfg.siteTitle),
      h('p', { class: 'lead', text: cfg.siteSubtitle }),
      h('p', { text: '卒業研究に取り掛かる前に、先行研究の読み方・記録のつけ方・問いの立て方・引用の書き方を、課題に取り組みながら学びます。最後に、研究の方向性（500字程度）を書いて提出します。' }),
      todayGuide(),
      h('h2', { text: '5日間の進め方' }),
      h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': '5日間の進め方' },
        h('table', { class: 'table' },
          h('caption', { text: '5日間の目安' }),
          h('thead', null, h('tr', null, h('th', { scope: 'col', text: '日' }), h('th', { scope: 'col', text: '取り組み' }), h('th', { scope: 'col', text: '目安' }))),
          h('tbody', null, cfg.schedule.map(function (d) {
            return h('tr', null, h('th', { scope: 'row', text: d.day + '日目' }),
              h('td', null, d.title, h('br'), d.routes.map(function (r, i) { return [i ? '・' : '', h('a', { href: '#/' + r, text: navTitle(stepById(r)) })]; })),
              h('td', { text: d.minutes }));
          })))),
      h('h2', { text: 'ステップの一覧' }),
      h('ol', { class: 'step-list' }, DATA.steps.map(function (s) {
        var st = Progress.stepStatus(s);
        return h('li', null, h('a', { href: '#/' + s.id, text: navTitle(s) }), '　', h('span', { class: 'nav-status st-' + st.code, text: st.icon + ' ' + st.label }));
      })),
      h('p', { class: 'field-help', text: 'Step5は、いつでも取り組めます。その他は順番に進めることをおすすめします。' }),
      Widgets.callout('caution', '最初に読んでください', h('ul', null,
        h('li', { text: '氏名・学籍番号などの個人情報は入力しないでください。' }),
        h('li', { text: '入力内容は、このブラウザにだけ保存されます。端末を変えるときはバックアップを使います。' }),
        h('li', { text: '生成AIの利用は、担当教員の指示に従ってください。' }))),
      h('p', null, h('a', { class: 'btn btn-primary btn-large', href: '#/intro' }, 'はじめにへ進む →'))
    ]);
  }

  function renderBackup(main) {
    var status = h('p', { class: 'copy-status', 'aria-live': 'polite' });
    var fallbackHost = h('div');
    var importStatus = h('p', { class: 'copy-status', 'aria-live': 'polite' });
    var fileId = 'import-file';
    append(main, [
      h('h1', { id: 'page-title', tabindex: '-1' }, 'バックアップとリセット'),
      h('p', { text: '入力内容は、このブラウザの中にだけ保存されています。端末を変えるときや、念のための控えとして、バックアップを取りましょう。' }),
      h('h2', { text: 'バックアップの書き出し' }),
      h('p', { text: '全回答を1つのファイル（JSON形式）として保存します。' }),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn-primary', onclick: function () {
        var blob = new Blob([JSON.stringify(Store.exportAll(), null, 2)], { type: 'application/json' });
        var a = document.createElement('a');
        var d = new Date();
        a.href = URL.createObjectURL(blob);
        a.download = 'senkou-kenkyu-backup-' + d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2) + '.json';
        document.body.appendChild(a); a.click(); a.remove();
        status.textContent = '✓ バックアップファイルを書き出しました（ダウンロードフォルダなどを確認してください）。';
      } }, 'バックアップを書き出す')),
      h('h2', { text: 'バックアップの読み込み' }),
      h('p', { text: '書き出したファイルを選ぶと、いまの内容をすべて置き換えます。' }),
      h('div', { class: 'field' }, h('label', { for: fileId, class: 'field-label', text: 'バックアップファイルを選ぶ' }),
        h('input', { type: 'file', id: fileId, accept: '.json,application/json', onchange: function (e) {
          var f = e.target.files[0]; if (!f) return;
          if (!window.confirm('いまの入力内容を、ファイルの内容で置き換えます。よろしいですか？')) { e.target.value = ''; return; }
          var r = new FileReader();
          r.onload = function () {
            try { Store.importAll(JSON.parse(r.result)); importStatus.textContent = '✓ 読み込みました。'; }
            catch (err) { importStatus.textContent = '✕ 読み込めませんでした：' + err.message; }
          };
          r.readAsText(f);
        } })),
      importStatus,
      h('h2', { text: '全回答のコピー' }),
      h('p', { text: '全回答を読みやすいテキストにしてコピーします（提出用テキストとは別です）。メモアプリなどに貼って控えにできます。' }),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', onclick: function () {
        Widgets.copyText(Widgets.buildAllText(DATA), status, fallbackHost);
      } }, '全回答をコピー')),
      status, fallbackHost,
      h('h2', { text: 'リセット' }),
      Widgets.callout('caution', 'リセットすると元に戻せません', h('p', { text: 'すべての入力内容を消します。先にバックアップを書き出してください。共有PCを使い終わったときにも使います。' })),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn btn-danger', onclick: function () {
        if (!window.confirm('先にバックアップを書き出しましたか？\n書き出していない場合は「キャンセル」を押し、上のボタンで書き出してください。')) return;
        if (!window.confirm('本当にすべての入力内容を消しますか？この操作は元に戻せません。')) return;
        Store.resetAll();
        location.hash = '#/';
      } }, 'すべての入力を消す（リセット）'))
    ]);
  }

  function renderAbout(main) {
    var a = DATA.about;
    append(main, [
      h('h1', { id: 'page-title', tabindex: '-1' }, a.heading),
      a.sections.map(function (s) {
        return h('section', null, h('h2', { text: s.heading }),
          (s.body || []).map(function (b) { return h('p', { text: b }); }),
          s.list ? h('ul', null, s.list.map(function (x) { return h('li', { text: x }); })) : null,
          s.credits ? h('ul', { class: 'credits' }, s.credits.map(function (c) { return h('li', null, Widgets.linkify(c)); })) : null);
      })
    ]);
  }

  /* ---------- ルーター ---------- */
  function parseRoute() {
    var m = (location.hash || '#/').replace(/^#\/?/, '').split('/');
    return { page: m[0] || 'top', anchor: m[1] || null };
  }

  function render(keepScroll) {
    var main = document.getElementById('main');
    var route = parseRoute();
    var samePage = currentRoute && currentRoute.page === route.page;
    currentRoute = route;
    main.textContent = '';
    var step = stepById(route.page);
    if (step) renderStep(step, main);
    else if (route.page === 'backup') renderBackup(main);
    else if (route.page === 'about') renderAbout(main);
    else { currentRoute.page = 'top'; renderTop(main); }
    var t = step ? navTitle(step) : route.page === 'backup' ? 'バックアップとリセット' : route.page === 'about' ? 'このサイトについて' : null;
    document.title = (t ? t + '｜' : '') + DATA.config.siteTitle;
    renderNav();
    storageWarning();
    closeMenu();
    if (keepScroll) return;
    var target = route.anchor && document.getElementById(route.anchor);
    if (target) { target.scrollIntoView(); target.focus({ preventScroll: true }); }
    else if (!samePage || !route.anchor) {
      window.scrollTo(0, 0);
      var title = document.getElementById('page-title');
      if (title) title.focus({ preventScroll: true });
    }
  }

  function rerender() {
    var y = window.scrollY;
    var active = document.activeElement && document.activeElement.id;
    render(true);
    window.scrollTo(0, y);
    if (active) { var el = document.getElementById(active); if (el) el.focus({ preventScroll: true }); }
  }

  /* ---------- スマホ用メニュー ---------- */
  function closeMenu() {
    var btn = document.getElementById('menu-btn');
    if (btn && btn.getAttribute('aria-expanded') === 'true') {
      btn.setAttribute('aria-expanded', 'false');
      document.getElementById('site-nav').classList.remove('is-open');
    }
  }

  function setupMenu() {
    var btn = document.getElementById('menu-btn');
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      document.getElementById('site-nav').classList.toggle('is-open', open);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && btn.getAttribute('aria-expanded') === 'true') { closeMenu(); btn.focus(); }
    });
  }

  /* ---------- 起動 ---------- */
  function showLoadError(err) {
    var main = document.getElementById('main');
    main.textContent = '';
    var isFile = location.protocol === 'file:';
    append(main, [
      h('h1', { id: 'page-title', text: '教材を表示できません' }),
      Widgets.callout('error', isFile ? 'ファイルを直接開いています' : '教材データを読み込めませんでした',
        h('p', { text: isFile
          ? 'このページは、ファイルをダブルクリックして開いても表示できません。教員から案内された公開URL（https://〜）で開いてください。'
          : 'ページを再読み込みしてください。直らない場合は、教員に連絡してください。' })),
      h('p', { class: 'field-help', text: '詳細：' + (err && err.message ? err.message : String(err)) })
    ]);
    document.getElementById('progress-text').textContent = '';
  }

  document.addEventListener('DOMContentLoaded', function () {
    setupMenu();
    loadAll().then(function (d) {
      DATA = d;
      Citation.configure(d.config.citation);
      Papers.init(d.papers, d.config);
      var s6 = d.steps.filter(function (s) { return s.id === 'step6'; })[0];
      s6.tasks.forEach(function (t) { if (t.type === 'parts') t._parts = s6.parts; });
      Widgets.registerTasks(d.steps);
      Progress.init(d.steps);
      window.addEventListener('hashchange', function () { render(); });
      document.addEventListener('store-change', function (e) {
        updateProgress();
        if (e.detail && e.detail.key === '*') render();
      });
      document.addEventListener('storage-failed', storageWarning);
      render();
      updateProgress();
    }).catch(showLoadError);
  });
})();
