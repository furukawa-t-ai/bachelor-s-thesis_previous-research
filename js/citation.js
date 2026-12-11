/* 引用・引用文献一覧の整形（大学のハーバード方式。教員決定事項は config.json citation を参照） */
(function () {
  'use strict';

  var cfg = {
    listAuthorSeparatorJa: ', ',
    inTextTwoAuthorsSeparatorJa: '・',
    inTextTwoAuthorsSeparatorEn: ' & ',
    inTextEtAlFrom: 3,
    inTextEtAlJa: 'ほか',
    inTextEtAlEn: ' et al.',
    subtitleSeparator: '：'
  };

  function isLatin(s) { return /^[\x00-\x7FÀ-ɏ\s.,'’-]+$/.test(s || ''); }
  function trim(s) { return (s || '').replace(/^\s+|\s+$/g, ''); }

  var Citation = {
    configure: function (c) { if (c) Object.keys(c).forEach(function (k) { cfg[k] = c[k]; }); },

    /* 空白・改行を除いた文字数 */
    countChars: function (s) { return (s || '').replace(/\s/g, '').length; },

    /* 著者欄（1行に1人）を配列に */
    splitAuthors: function (text) {
      if (Array.isArray(text)) return text.map(trim).filter(Boolean);
      return (text || '').split(/\r?\n/).map(trim).filter(Boolean);
    },

    /* 姓の取り出し：「林田 敏裕」→林田、「Seikei, T.」→Seikei。空白がない和名はそのまま返す */
    surnameOf: function (name) {
      name = trim(name);
      if (!name) return '';
      if (name.indexOf(',') >= 0) return trim(name.split(',')[0]);
      var parts = name.split(/[\s　]+/);
      return parts[0];
    },

    /* 一覧用の和名：姓と名の間の空白を詰める */
    listNameJa: function (name) { return trim(name).replace(/[\s　]+/g, ''); },

    normalizePages: function (p) {
      return trim(p).replace(/\d+_(\d+)/g, '$1').replace(/[‐－―ー–—]/g, '-');
    },

    normalizeTitleJa: function (t) {
      return trim(t).replace(/\s*[:：]\s*/g, cfg.subtitleSeparator);
    },

    /* 本文中：文の主語として使う形 例：林田ほか（2024） */
    inTextNarrative: function (surnames, year, en) {
      surnames = (surnames || []).filter(Boolean);
      if (!surnames.length) return '（著者未入力）';
      en = en === undefined ? surnames.every(isLatin) : en;
      var who;
      if (surnames.length >= cfg.inTextEtAlFrom) who = surnames[0] + (en ? cfg.inTextEtAlEn : cfg.inTextEtAlJa);
      else if (surnames.length === 2) who = surnames.join(en ? cfg.inTextTwoAuthorsSeparatorEn : cfg.inTextTwoAuthorsSeparatorJa);
      else who = surnames[0];
      return en ? who + ' (' + (year || '発行年') + ')' : who + '（' + (year || '発行年') + '）';
    },

    /* 本文中：括弧書き 例：（林田ほか 2024） */
    inTextParen: function (surnames, year, en) {
      surnames = (surnames || []).filter(Boolean);
      if (!surnames.length) return '（著者未入力）';
      en = en === undefined ? surnames.every(isLatin) : en;
      var who;
      if (surnames.length >= cfg.inTextEtAlFrom) who = surnames[0] + (en ? cfg.inTextEtAlEn : cfg.inTextEtAlJa);
      else if (surnames.length === 2) who = surnames.join(en ? cfg.inTextTwoAuthorsSeparatorEn : cfg.inTextTwoAuthorsSeparatorJa);
      else who = surnames[0];
      return en ? '(' + who + ' ' + (year || '発行年') + ')' : '（' + who + ' ' + (year || '発行年') + '）';
    },

    /* ビルダーの1件を整形 */
    format: function (e) {
      e = e || {};
      var kind = e.kind || 'journal';
      var authors = Citation.splitAuthors(e.authors);
      var en = kind === 'journalEn';
      var surnames = e.surnames && e.surnames.length ? e.surnames : authors.map(Citation.surnameOf);
      var year = trim(e.year);
      var a, list;
      if (en) {
        if (authors.length <= 1) a = authors[0] || '';
        else a = authors.slice(0, -1).join(', ') + ', and ' + authors[authors.length - 1];
        list = a + ' (' + year + ') “' + trim(e.title) + '”, ' + trim(e.journal) + ' ' + trim(e.volume) +
          (trim(e.issue) ? ' (' + trim(e.issue) + ')' : '') + ': ' + Citation.normalizePages(e.pages) + '.';
      } else {
        a = authors.map(Citation.listNameJa).join(cfg.listAuthorSeparatorJa);
        if (kind === 'journal') {
          list = a + '（' + year + '）「' + Citation.normalizeTitleJa(e.title) + '」『' + trim(e.journal) + '』' +
            trim(e.volume) + (trim(e.issue) ? '（' + trim(e.issue) + '）' : '') + '：' + Citation.normalizePages(e.pages) + '．';
        } else if (kind === 'book') {
          list = a + '（' + year + '）『' + Citation.normalizeTitleJa(e.title) + '』' + trim(e.publisher) + '．';
        } else if (kind === 'chapter') {
          list = a + '（' + year + '）「' + Citation.normalizeTitleJa(e.chapterTitle) + '」' + trim(e.editors) + '編『' +
            Citation.normalizeTitleJa(e.title) + '』' + trim(e.publisher) + ', ' + Citation.normalizePages(e.pages) + '．';
        } else if (kind === 'web') {
          list = a + '、' + trim(e.siteTitle) + '、' + trim(e.url) + '、（' + trim(e.accessDate) + '）．';
        }
      }
      return {
        list: list || '',
        narrative: kind === 'web' ? '' : Citation.inTextNarrative(surnames, year, en),
        paren: kind === 'web' ? '' : Citation.inTextParen(surnames, year, en),
        en: en,
        sortKey: (en ? '2' : '1') + (trim(e.reading) || (en ? (surnames[0] || '').toLowerCase() : '￿' + (surnames[0] || ''))) + ' ' + year,
        hasReading: en || !!trim(e.reading)
      };
    },

    entryComplete: function (e, builderTask) {
      if (!e) return false;
      var kind = (builderTask.kinds || []).filter(function (k) { return k.id === (e.kind || 'journal'); })[0];
      if (!kind) return false;
      return kind.required.every(function (f) {
        if (f === 'authors') return Citation.splitAuthors(e.authors).length > 0;
        return trim(e[f]).length > 0;
      });
    },

    /* 一覧の並べ替え：邦文（読みの五十音順）→欧文（アルファベット順）、同一著者は発行年順 */
    sortList: function (formatted) {
      return formatted.slice().sort(function (x, y) { return x.sortKey.localeCompare(y.sortKey, 'ja'); });
    }
  };

  window.Citation = Citation;
})();
