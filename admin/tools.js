/* Tatum Time editor tools. Loaded by admin/index.html after the CMS (Decap) itself.
     1. Games      live Celtics data from ESPN: scoreboard card, Game tab, "Start a recap"
     2. Preview    the article exactly as the site shows it, and the field that moves the big photo
     3. Checks     score, names and blanks - under the article and again on Publish
     4. It's live  says when the published version is really on the site, with share buttons
     5. Photos     makes uploads small (WebP) in the browser, fixes file names, stops unusable files
   Helpers only: if ESPN is down or one part fails, the CMS keeps working without it.
   Written for the Decap version pinned in index.html - parts 3 and 5 listen to its
   buttons, so try both after changing that version. */
(function () {
  'use strict';
  var TT = window.TT, CMS = window.CMS, h = window.h, createClass = window.createClass;
  if (!TT || !CMS) return;
  var esc = TT.esc;
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function getJson(url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); }
  function copy(text, btn) { window.ttCopyText(text, btn, btn.textContent); }

  /* ================= 1. GAMES ================= */
  var API = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/';
  var G = { done: [], next: null, live: null, season: '', names: [], boxes: {} }, gamesAt = 0, gamesJob = null;

  function scoreOf(t) { var v = t.score; if (v && typeof v === 'object') v = v.displayValue != null ? v.displayValue : v.value; v = parseInt(v, 10); return isNaN(v) ? null : v; }
  function parseGame(ev) {
    var c = (ev.competitions || [])[0] || {}, cs = c.competitors || [], type = (c.status && c.status.type) || {};
    var isBos = function (t) { return !!t.team && t.team.abbreviation === 'BOS'; };
    var bos = cs.filter(isBos)[0], opp = cs.filter(function (t) { return !isBos(t); })[0];
    if (!bos || !opp || !opp.team) return null;
    var rec = (bos.record || []).filter(function (r) { return r.type === 'total'; })[0];
    var g = { id: String(ev.id), date: new Date(ev.date), live: type.state === 'in', bos: scoreOf(bos), opp: scoreOf(opp),
      name: opp.team.shortDisplayName || opp.team.displayName || '', full: opp.team.displayName || '', home: bos.homeAway === 'home',
      ot: (String(type.shortDetail || '').match(/\/(\d*OT)/) || [])[1] || '', record: rec ? rec.displayValue : '' };
    g.day = TT.todayET(g.date);
    g.done = !!type.completed && g.bos != null && g.opp != null;
    g.won = g.bos > g.opp;
    return g;
  }
  /* schedule + standing + roster; asked again at most every 2 minutes, so a tab left open still knows tonight's final */
  function loadGames() {
    if (gamesJob && Date.now() - gamesAt < 120000) return gamesJob;
    gamesAt = Date.now();
    var soft = function (p) { return p.catch(function () { return null; }); };
    gamesJob = Promise.all([getJson(API + 'teams/bos/schedule'), soft(getJson(API.replace('/site/v2/', '/v2/') + 'standings')), soft(getJson(API + 'teams/bos/roster'))]).then(function (r) {
      var all = (r[0].events || []).map(parseGame).filter(Boolean).sort(function (a, b) { return a.date - b.date; });
      G.done = all.filter(function (g) { return g.done; });
      G.live = all.filter(function (g) { return g.live; })[0] || null;
      G.next = all.filter(function (g) { return !g.done && !g.live && g.date > Date.now() - 3 * 36e5; })[0] || null;
      G.all = all;
      G.season = seasonLine(TT.standingOf(r[1], 'BOS'));
      if (r[2]) G.names = (r[2].athletes || []).map(function (a) { return a.displayName; }).filter(Boolean);
      refreshCheck();
      return G;
    });
    gamesJob.catch(function () { gamesJob = null; });
    return gamesJob;
  }
  /* record / seed / streak, same numbers as the site's courtside ticker */
  function seasonLine(t) {
    if (!t) return '';
    return [t.wins + '-' + t.losses, t.playoffSeed && '#' + t.playoffSeed + ' East', t.streak && (t.streak > 0 ? 'W' : 'L') + Math.abs(t.streak) + ' streak'].filter(Boolean).join(' · ');
  }
  /* one game's box score, plus every score that was on the board during the game */
  function loadBox(id) {
    if (!G.boxes[id]) {
      G.boxes[id] = getJson(API + 'summary?event=' + id).then(function (j) {
        var b = TT.boxScore(j); if (!b) throw new Error('no box score yet');
        b.during = {};
        (j.plays || []).forEach(function (p) { b.during[p.awayScore + '-' + p.homeScore] = b.during[p.homeScore + '-' + p.awayScore] = 1; });
        G.boxes[id].got = b;
        return b;
      });
      G.boxes[id].catch(function () { delete G.boxes[id]; });
    }
    return G.boxes[id];
  }
  var statsLink = function (g) { return 'https://www.espn.com/nba/boxscore/_/gameId/' + g.id; };
  var where = function (g) { return g.home ? 'vs' : '@'; };
  var shortDay = function (g) { return g.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' }); };
  var longDay = function (g) { return g.date.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'America/New_York' }) + ' ' + g.date.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', timeZone: 'America/New_York' }); };
  var scoreCard = function (g) { return window.ttBlocks.score({ teamA: 'Celtics', scoreA: g.bos, teamB: g.name, scoreB: g.opp }); };
  /* a player's night the way Dan writes it: 28 PTS (10/16 FG, 7/12 3PT), 3 REB, 5 AST */
  function lineText(p) {
    var shots = [p.fg.join('/') + ' FG'];
    if (p.tp[0]) shots.push(p.tp.join('/') + ' 3PT');
    if (p.ft[1] > 1) shots.push(p.ft.join('/') + ' FT');
    return [p.pts + ' PTS' + (p.fg[1] || p.ft[1] ? ' (' + shots.join(', ') + ')' : ''), p.reb && p.reb + ' REB', p.ast && p.ast + ' AST', p.stl && p.stl + ' STL', p.blk && p.blk + ' BLK'].filter(Boolean).join(', ');
  }

  /* ---- scoreboard card, on the post list only ---- */
  function drawCard() {
    var box = $('tt-score'), body = $('tt-score-body'); if (!box || !body) return;
    loadGames().then(function () {
      var last = G.done[G.done.length - 1], n = G.next, html = '';
      if (G.live) html += '<div class="tts-h">Playing now</div><div class="tts-line">Celtics ' + where(G.live) + ' ' + esc(G.live.name) + '</div>';
      if (last) html += '<div class="tts-h">' + (last.won ? 'W' : 'L') + ' · Last Result</div><div class="tts-line">Celtics ' + last.bos + ' ' + where(last) + ' ' + esc(last.name) + ' ' + last.opp + '</div>';
      html += '<div class="tts-h">Next Game</div><div class="tts-sub">' + (n ? where(n) + ' ' + esc(n.name) + ' · ' + n.date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + ' ' + n.date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'Schedule coming soon ☘️') + '</div>';
      if (G.season) html += '<div class="tts-h">Season</div><div class="tts-sub">' + esc(G.season) + '</div>';
      body.innerHTML = html;
      if (last) {
        var b = el('button', 'tts-copy tts-main tt-menu-btn', '✍️ Start a recap'); b.type = 'button';
        b.onclick = function () { openGameTab(last.id); };
        body.appendChild(b);
      }
      box.style.display = 'block';
    }).catch(function () {});   // stays hidden if ESPN is unreachable
  }

  /* ---- Game tab in the Toolkit: pick a game, tick the stars, start the recap or copy lines ---- */
  var picked = null;
  function openGameTab(id) {
    if (id) picked = id;
    document.querySelectorAll('.tt-menu').forEach(function (m) { m.classList.toggle('open', m.id === 'tt-toolkit'); });
    var tab = document.querySelector('.tt-tab[data-pane="tt-pane-game"]'); if (tab) tab.click();
  }
  function drawGameTab() {
    var pane = $('tt-pane-game'); if (!pane) return;
    if (!pane.firstChild) pane.innerHTML = '<div class="tt-sub">Loading the games…</div>';
    loadGames().then(function () {
      var games = G.done.slice(-6).reverse();
      if (!games.length) { pane.innerHTML = '<div class="tt-sub">No finished games yet this season.</div>'; return; }
      var g = games.filter(function (x) { return x.id === picked; })[0] || games[0];
      pane.innerHTML = '';
      var sel = el('select', 'tt-select'); sel.setAttribute('aria-label', 'Which game');
      games.forEach(function (x) { var o = el('option'); o.value = x.id; o.textContent = shortDay(x) + ': Celtics ' + x.bos + ' ' + where(x) + ' ' + x.name + ' ' + x.opp; o.selected = x === g; sel.appendChild(o); });
      sel.onchange = function () { picked = sel.value; drawGameTab(); };
      pane.appendChild(sel);
      var start = el('button', 'tt-copy tt-wide', '✍️ Start a recap of this game'); start.type = 'button'; start.disabled = true;
      pane.appendChild(start);
      pane.appendChild(el('div', 'tt-sub', 'Opens a new post with the headline, the final score, the box score link and the ticked players filled in. You write the rest.'));
      var list = el('div', 'tt-players', '<div class="tt-sub">Loading the box score…</div>'); pane.appendChild(list);
      var row = el('div', 'tt-two');
      [['📋 Copy score card', function () { return scoreCard(g); }], ['🔗 Copy stats link', function () { return statsLink(g); }]].forEach(function (x) { var b = el('button', 'tts-copy', x[0]); b.type = 'button'; b.onclick = function () { copy(x[1](), b); }; row.appendChild(b); });
      pane.appendChild(row);
      var players = [];
      start.onclick = function () { startRecap(g, players.filter(function (p) { return p.on; })); };
      loadBox(g.id).then(function (box) {
        if (!box.done) throw new Error('not final');
        list.innerHTML = '';
        players = box.players.map(function (p, i) {
          var x = { p: p, on: i < 3 }, r = el('div', 'tt-player'), l = el('label'), c = el('input'), t = el('span', '', '<b>' + esc(p.name) + '</b><small>' + esc(lineText(p)) + '</small>'), b = el('button', 'tt-copy', 'Copy');
          c.type = 'checkbox'; c.checked = x.on; c.onchange = function () { x.on = c.checked; };
          b.type = 'button'; b.title = 'Copy this line as text'; b.onclick = function () { copy(p.name + ' - ' + lineText(p), b); };
          l.appendChild(c); l.appendChild(t); r.appendChild(l); r.appendChild(b); list.appendChild(r);
          return x;
        });
        start.disabled = false;
      }).catch(function () { list.innerHTML = '<div class="tt-sub">ESPN has no box score for this game yet. The score and the link work already.</div>'; start.disabled = false; });
    }).catch(function () { pane.innerHTML = '<div class="tt-sub">ESPN isn\'t answering right now. Try again in a minute.</div>'; });
  }

  /* The CMS fills a new post from its web address, but turns < and > into plain text on the way.
     So the cards travel as short codes, [[score|..]] and [[stats|..]], which the blocks in
     index.html read like their normal HTML. expandCodes() is for text saved without an edit. */
  var plain = function (s) { return String(s || '').replace(/[|[\]]/g, ''); };
  function recapBody(g, stars) {
    var three = stars.length === 3, after = (G.all || []).filter(function (x) { return x.date > g.date; })[0], tail = [];
    if (g.record) tail.push('Boston is now ' + g.record + '.');
    if (after && !after.done && !after.live) tail.push('Next up: ' + where(after) + ' ' + plain(after.name) + ' on ' + longDay(after) + '.');
    return ['[[score|Celtics|' + g.bos + '|' + plain(g.name) + '|' + g.opp + ']]', '[Your opening: how the game went]']
      .concat(stars.length ? [three ? '3 Stars Of The Game:' : 'Top Performers:'] : [])
      .concat(stars.map(function (s, i) { return '[[stats|' + (three ? '⭐️⭐️⭐️'.slice(i * 2) + ' ' : '') + plain(s.p.name) + '|' + TT.statBits(s.p, 4).join(' · ') + ']]'; }))
      .concat(['[The moment that decided it]']).concat(tail.length ? [tail.join(' ')] : []).join('\n\n');
  }
  function recapTitle(g) { return 'Celtics ' + (g.won ? 'Beat ' : 'Fall To ') + g.name + ' ' + Math.max(g.bos, g.opp) + '-' + Math.min(g.bos, g.opp) + (g.ot ? ' In ' + g.ot : ''); }
  function startRecap(g, stars) {
    var q = { title: recapTitle(g), category: 'Recap', gameLink: statsLink(g), body: recapBody(g, stars) };
    var to = '#/collections/blog/new?' + Object.keys(q).map(function (k) { return k + '=' + encodeURIComponent(q[k]); }).join('&');
    $('tt-toolkit').classList.remove('open');
    if (!/\/blog\/new/.test(location.hash)) { location.hash = to; return; }
    // a new post is open already: step back to the list first (the CMS asks about unsaved work there)
    location.hash = '#/collections/blog';
    setTimeout(function () { if (!/\/blog\/new/.test(location.hash)) location.hash = to; }, 400);
  }
  function expandCodes(md) {
    var B = window.ttBlocks, un = B.fromCode;
    return String(md || '').replace(/\[\[score\|([^|\]]*)\|(\d+)\|([^|\]]*)\|(\d+)\]\]/g, function (m, a, x, b, y) { return B.score({ teamA: un(a), scoreA: x, teamB: un(b), scoreB: y }); })
      .replace(/\[\[stats\|([^|\]]*)\|([^\]]*)\]\]/g, function (m, n, s) { var t = un(s).split(' · '); return B.stats({ name: un(n), stat1: t[0], stat2: t[1], stat3: t[2], stat4: t[3] }); });
  }

  /* ================= 2. PREVIEW ================= */
  CMS.registerPreviewStyle('/css/fonts.css');
  CMS.registerPreviewStyle('/css/article.css');
  CMS.registerPreviewStyle('body{min-height:100vh}main{padding-top:24px}', { raw: true });
  var roster = [], preview = null, heroImg = null;   // players with a page on the site: the first mention of each one is a link there
  getJson('/content/players.json').then(function (list) { roster = list; if (preview) preview.forceUpdate(); }).catch(function () {});
  // links open in a new tab, or the preview itself would wander off to that page
  function openLink(e) { var a = e.target.closest && e.target.closest('a[href]'); if (a) { e.preventDefault(); window.open(a.href, '_blank', 'noopener'); } }
  function fieldsOf(entry) { var d = entry && entry.get('data'); d = d && d.toJS ? d.toJS() : {}; d.body = expandCodes(d.body); return d; }
  function render(d) { var m = window.marked; return TT.shiftHeadings((m.marked && m.marked.parse ? m.marked.parse : m.parse)(d.body || '')); }   // same as build-posts.js
  if (h && createClass) CMS.registerPreviewTemplate('blog', createClass({
    componentDidMount: function () { preview = this; },
    componentWillUnmount: function () { if (preview === this) preview = null; },
    render: function () {
      var d = fieldsOf(this.props.entry), getAsset = this.props.getAsset, html = render(d), hero = TT.heroOf(d.image, html);
      // photos uploaded just now only exist in the browser until the post is published
      var src = function (u) { var a = u && getAsset(u); return a && a.path !== 'empty.svg' ? String(a) : u; };
      var body = TT.articleHtml({ html: TT.linkPlayers(html, roster), image: d.image, gameLink: d.gameLink }, function (u) { return 'src="' + esc(src(u)) + '"'; });
      return h('main', { onClick: openLink }, h('div', { className: 'wrap' },
        h('span', { className: 'cat' }, d.category || 'Recap'),
        h('h1', {}, (d.emoji || '🏀') + ' ' + (d.title || 'Your headline')),
        h('div', { className: 'meta' }, h('b', {}, 'Dan MacLean'), ' · ' + TT.fmtDisplayDate(d.date || TT.todayET()) + ' · ' + TT.readMins(html) + ' min read'),
        hero ? h('img', { className: 'hero-img', ref: function (n) { heroImg = n; }, src: src(hero.replace(/&amp;/g, '&')), alt: '', style: { objectPosition: TT.focusPos(d.imageFocus) } }) : null,
        h('div', { className: 'article', dangerouslySetInnerHTML: { __html: body } })));
    }
  }));

  /* The CMS redraws a field only when that field's own value changes. The two fields below depend
     on the whole post, so they look twice a second whether anything in it is different. */
  var Follows = {
    componentDidMount: function () { var me = this, seen = this.props.getEntry(); this.look = setInterval(function () { var e = me.props.getEntry(); if (e !== seen) { seen = e; me.forceUpdate(); } }, 500); },
    componentWillUnmount: function () { clearInterval(this.look); },
    shouldComponentUpdate: function () { return true; },
    isValid: function () { return true; }
  };

  /* ---- Hero Photo Position: the photo in the shape it has on the page, moved like a cover photo.
     A mouse drags the photo itself, fingers use the slider (dragging has to scroll the page there). ---- */
  var SHAPE = 2.2;   // width / height of .hero-img in css/article.css
  var MOUSE = window.matchMedia('(any-pointer: fine)').matches;
  if (h && createClass) CMS.registerWidget('tt-position', createClass({
    mixins: [Follows],
    getInitialState: function () { return { ratio: 0, at: null, broken: '' }; },   // ratio = the photo's own shape, at = 0 to 1 while it's being moved
    componentWillUnmount: function () { clearTimeout(this.later); },
    photo: function () {
      var e = this.props.getEntry(), d, a;
      if (e !== this.entry) { this.entry = e; d = fieldsOf(e); this.hero = TT.heroOf(d.image, render(d)).replace(/&amp;/g, '&'); }
      a = this.hero && this.props.getAsset(this.hero);
      return a && a.path !== 'empty.svg' ? String(a) : this.hero;
    },
    value: function () { return this.props.getEntry().getIn(['data', this.props.field.get('name')]) || ''; },   // not props.value: the CMS holds that back while photos are loading
    axis: function () { return this.state.ratio > SHAPE ? 0 : 1; },   // 0 = moves sideways (very wide photos), 1 = up and down
    css: function () {
      if (this.state.at == null) return TT.focusPos(this.value());
      var n = Math.round(this.state.at * 100) + '%'; return this.axis() ? '50% ' + n : n + ' 50%';
    },
    move: function (to, then) { var me = this; this.setState({ at: Math.max(0, Math.min(1, to)) }, function () { if (heroImg) heroImg.style.objectPosition = me.css(); if (then) then(); }); },
    done: function () { clearTimeout(this.later); if (this.state.at == null) return; var v = this.css(); if (v !== this.value()) this.props.onChange(v); this.setState({ at: null }); },
    drag: function (e) {
      if (e.pointerType === 'touch' || e.button) return;
      var me = this, box = e.currentTarget, x = e.clientX, y = e.clientY, axis = this.axis(), r = box.getBoundingClientRect(), from = TT.focusXY(this.value())[axis];
      var spare = axis ? r.width / this.state.ratio - r.height : r.height * this.state.ratio - r.width;   // how much of the photo is out of view, in pixels
      if (spare < 2) return;
      e.preventDefault(); box.setPointerCapture(e.pointerId);
      var to = function (m) { return from - (axis ? m.clientY - y : m.clientX - x) / spare; }, stop = function () { box.onpointermove = box.onpointerup = box.onpointercancel = null; };
      box.onpointermove = function (m) { me.move(to(m)); };
      box.onpointercancel = function () { stop(); me.done(); };
      box.onpointerup = function (m) { stop(); if (to(m) === from) me.done(); else me.move(to(m), me.done); };   // Safari may hand over the last bit of the way only here
    },
    slide: function (e) { var me = this; this.move(e.target.value / 100); clearTimeout(this.later); this.later = setTimeout(function () { me.done(); }, 250); },
    render: function () {
      var me = this, src = this.photo(), axis = this.axis(), ratio = this.state.ratio, auto = this.state.at == null && !/^(top|middle|bottom|left|right|\d)/i.test(this.value());
      var fixed = ratio && Math.abs(ratio / SHAPE - 1) < .02, now = this.state.at == null ? TT.focusXY(this.value())[axis] : this.state.at;
      if (!src || src === this.state.broken) return h('div', { className: 'tt-pos', id: this.props.forID }, h('p', {}, src ? 'The photo can\'t be loaded right now.' : 'No photo yet. Add one above, or put one in the article.'));
      return h('div', { className: 'tt-pos' },
        h('div', { className: 'tt-pos-frame' + (ratio && !fixed ? ' on' : '') + (axis ? '' : ' side'), onPointerDown: this.drag },
          h('img', { key: src, src: src, alt: '', draggable: false, style: { objectPosition: this.css() }, onLoad: function (e) { me.setState({ ratio: e.target.naturalWidth / e.target.naturalHeight || 0 }); }, onError: function () { me.setState({ broken: src }); } })),
        ratio && !fixed ? h('div', { className: 'tt-pos-row' },
          h('span', {}, axis ? 'Top' : 'Left'),
          h('input', { type: 'range', id: this.props.forID, min: 0, max: 100, value: Math.round(now * 100), onChange: this.slide, 'aria-label': 'Which part of the photo to show' }),
          h('span', {}, axis ? 'Bottom' : 'Right'),
          h('button', { type: 'button', disabled: auto, onClick: function () { me.props.onChange('Center'); me.setState({ at: null }); } }, 'Automatic')) : null,
        h('p', {}, fixed ? 'This photo fits the banner exactly, so there is nothing to move.' : auto ? 'Automatic keeps faces in view on most photos. Not right? ' + (MOUSE ? 'Drag the photo, or use the slider.' : 'Move it with the slider.') : 'Moved by you. The post cards and the link previews follow.'));
    }
  }));

  /* ================= 3. CHECKS ================= */
  var NICKS = { Cavaliers: 'Cavs', Mavericks: 'Mavs', '76ers': 'Sixers', Timberwolves: 'Wolves', 'Trail Blazers': 'Blazers' };
  var STAFF = ['Joe Mazzulla', 'Brad Stevens'];
  var fold = function (s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'"); };
  function editDistance(a, b) {
    var prev = [], i, j, row; for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) { row = [i]; for (j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = row; }
    return prev[b.length];
  }
  function mentions(text, g) {
    return [g.name, NICKS[g.name], g.full.replace(new RegExp('\\s*' + g.name + '$'), '')].some(function (n) { return n && text.toLowerCase().indexOf(n.toLowerCase()) >= 0; });
  }
  var daysBetween = function (a, b) { return Math.round((Date.parse(a) - Date.parse(b)) / 864e5); };
  /* which game a post is about: its box score link, else a final from the last 3 days whose opponent it names */
  function gameOf(d, text) {
    var id = (String(d.gameLink || '').match(/gameId[/=](\d+)/) || [])[1];
    if (id) return G.done.filter(function (g) { return g.id === id; })[0] || null;
    var day = String(d.date || '').slice(0, 10) || TT.todayET();
    for (var i = G.done.length - 1; i >= 0; i--) { var n = daysBetween(day, G.done[i].day); if (n >= 0 && n <= 3 && mentions(text, G.done[i])) return G.done[i]; }
    return null;
  }
  /* a name that is almost, but not quite, one of the players in the game */
  function nameSlips(text, known) {
    var out = {}, K = known.map(function (n) { var w = TT.bareName(fold(n)).split(/\s+/); return { name: n, first: w[0], last: w.slice(1).join(' ') }; }).filter(function (k) { return k.last; });
    var firsts = {}, lasts = {}; K.forEach(function (k) { firsts[k.first] = 1; lasts[k.last] = 1; });
    var near = function (a, b, max) { return a !== b && a[0] === b[0] && b.indexOf(a) !== 0 && a.indexOf(b) !== 0 && editDistance(a, b) <= max; };   // Steph for Stephen is a nickname, not a slip
    var words = fold(text).replace(/'s\b/g, '').match(/[A-Z][A-Za-z'-]+|[.!?;:,()\n]+|\S+/g) || [];
    words.forEach(function (w, i) {
      var next = words[i + 1] || '', full = w + ' ' + next;
      if (!/^[A-Z][a-z]/.test(w)) return;
      K.forEach(function (k) {
        if (full === k.first + ' ' + k.last) return;
        if (next === k.last && !firsts[w] && near(w, k.first, k.first.length > 5 ? 3 : 2)) out[full] = k.name;
        else if (w === k.first && !lasts[next] && near(next, k.last, 2) && k.last.length > 4) out[full] = k.name;
        else if (k.last.length >= 7 && !lasts[w] && !firsts[w] && near(w, k.last, k.last.length > 8 ? 2 : 1)) out[w] = k.last;
      });
    });
    var found = Object.keys(out).filter(function (x, i, all) { return !all.some(function (y) { return y !== x && y.slice(-x.length - 1) === ' ' + x; }); });   // not the last name again on its own
    return found.map(function (x) { return { k: 'name ' + x, t: '“' + x + '” - did you mean ' + out[x] + '?' }; });
  }
  /* everything worth a second look, plus what was checked */
  function check(d) {
    var body = String(d.body || ''), bad = [], text, g, box, cards = [], final;
    var words = String(d.title || '') + '\n' + body.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/<div class="(?:post-score|cal-grid)">.*$/gm, ' ').replace(/<[^>]*>/g, ' ')
      .replace(/(^|[^\\])\[([^\]\n]*)\]\([^)]*\)/g, '$1$2').replace(/https?:\/\/\S+/g, ' ');   // links keep only their words
    text = words.replace(/\\([^\w\s])/g, '$1');
    var add = function (k, t) { if (!bad.some(function (b) { return b.k === k; })) bad.push({ k: k, t: t }); };

    // blanks left over from a recipe or the recap starter
    (text.match(/\[[^\]\n]{1,90}\](?!\()|==(?:PTS|REB|AST|key stat|a stat)==/g) || []).forEach(function (m) { if (/[a-z]/i.test(m) && !/^\[\[/.test(m)) add('blank ' + m, 'Still a blank to fill in: ' + m); });
    if (/"ps-score">0+</.test(body)) add('zero card', 'The score card still says 000.');
    if (/"sh-num">0+</.test(body)) add('zero stat', 'The Big Stat still says 00.');
    if (/(file:\/\/|\/Users\/|blob:)/.test(body)) add('local file', 'Something in the text only exists on your computer (a file:// address). Add it with the photo button instead.');
    if (/\.(heic|heif|jxl|tiff?)\b/i.test(String(d.image || '') + body)) add('photo type', 'One photo is a HEIC, JXL or TIFF file. Most browsers can\'t show it: upload it as a JPG instead.');

    // the score
    g = gameOf(d, text);
    if (g) {
      if (!G.boxes[g.id]) loadBox(g.id).then(refreshCheck, function () {});
      box = (G.boxes[g.id] || {}).got; final = 'the final was Celtics ' + g.bos + ', ' + g.name + ' ' + g.opp + '.';
      var finals = {}; G.done.forEach(function (x) { finals[x.bos + '-' + x.opp] = finals[x.opp + '-' + x.bos] = 1; });
      if (box) text.replace(/(^|[^\d-])(\d{2,3}) ?[-\u2013\u2014] ?(\d{2,3})(?![\d%]|-\d)/g, function (m, pre, a, b) {
        var hi = Math.max(a, b), lo = Math.min(a, b), one = [a, b].filter(function (n) { return +n === g.bos || +n === g.opp; }).length;
        if (hi >= 75 && lo >= 40 && one === 1 && !finals[+a + '-' + +b] && !box.during[+a + '-' + +b]) add('score ' + a + b, 'You wrote ' + a + '-' + b + ', but ' + final);
        return m;
      });
      body.replace(/<div class="post-score">.*?"ps-team">(.*?)<.*?"ps-score">(\d+)<.*?"ps-team">(.*?)<.*?"ps-score">(\d+)</g, function (m, a, x, b, y) { cards.push([a, +x, b, +y]); return m; });
      cards.forEach(function (c) {
        var bosFirst = /celtics|boston/i.test(c[0]), other = bosFirst ? c[2] : c[0], mine = bosFirst ? c[1] : c[3], theirs = bosFirst ? c[3] : c[1];
        if (mentions(other, g) && mine && theirs && !finals[mine + '-' + theirs]) add('card ' + c.join(), 'The score card says ' + mine + '-' + theirs + ', but ' + final);
      });
      if (d.gameLink && !mentions(text, g)) add('link ' + g.id, 'The box score link goes to the ' + g.name + ' game (' + shortDay(g) + '), but the post never mentions them.');
    }
    // the names
    nameSlips(text, G.names.concat(box ? box.names : [], STAFF)).forEach(function (x) { add(x.k, x.t); });
    return { bad: bad, game: g, box: box };
  }

  /* the "Before You Publish" field under the article: saves nothing */
  var panel = null;
  function draft() { return panel && fieldsOf(panel.props.getEntry()); }   // the open post as it is this second
  function refreshCheck() { if (panel) try { panel.forceUpdate(); } catch (e) {} }
  if (h && createClass) CMS.registerWidget('tt-check', createClass({
    mixins: [Follows],
    componentDidMount: function () { panel = this; loadGames().catch(function () {}); },   // when posts change places, the old form's goodbye comes after the new one's first render
    componentWillUnmount: function () { if (panel === this) panel = null; },
    render: function () {
      var d = fieldsOf(this.props.getEntry()), rows = [], r;
      try { r = check(d); } catch (e) { console.error(e); return h('div', { className: 'tt-check', id: this.props.forID }, 'The check isn\'t working right now. Publish as usual.'); }
      r.bad.forEach(function (b) { rows.push(h('li', { key: b.k, className: 'tt-bad' }, b.t)); });
      if (!r.bad.length) rows.push(h('li', { key: 'ok', className: 'tt-ok' }, r.box ? 'Score, names and blanks look right.' : 'Names and blanks look right.'));
      rows.push(h('li', { key: 'how', className: 'tt-info' }, r.game ? 'Checked against Celtics ' + r.game.bos + ', ' + r.game.name + ' ' + r.game.opp + ' (' + shortDay(r.game) + ').' : 'Not tied to a recent game, so scores aren\'t checked.'));
      if (!TT.isUp(d)) rows.push(h('li', { key: 'when', className: 'tt-when' }, 'Scheduled: after you press Publish, this post goes up by itself on ' + TT.fmtDue(d) + ' (Boston time). Nobody sees it before.'));
      return h('ul', { className: 'tt-check', id: this.props.forID }, rows);
    }
  }));

  /* On Publish: the same list once more, before anything is saved. Dan can always publish anyway,
     and is not asked twice about the same things in the same post. */
  var accepted = '';
  function guard(e) {
    var item = e.target.closest && e.target.closest('[role="menuitem"]'), label = item && item.textContent.trim(), post, bad, same;
    if (!panel || !/^Publish (now|and)/i.test(label || '') || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
    try { post = draft(); bad = check(post).bad; } catch (x) { return; }
    same = post.title + bad.map(function (b) { return '|' + b.k; }).join('');
    if (!bad.length || same === accepted) return;
    e.preventDefault(); e.stopImmediatePropagation();
    var d = $('tt-ask'); $('tt-ask-list').innerHTML = bad.map(function (b) { return '<li>' + esc(b.t) + '</li>'; }).join('');
    $('tt-ask-back').onclick = function () { d.close(); };
    $('tt-ask-go').onclick = function () { accepted = same; d.close(); setTimeout(function () { pressPublish(label, 8); }, 50); };
    d.showModal(); $('tt-ask-back').focus();
  }
  /* The menu closed when the question opened: open it again and press the same line. Runs a moment
     after the click on "Publish anyway", because the menu closes on any click outside of it. */
  function pressPublish(label, tries) {
    var is = function (sel, text) { return Array.prototype.filter.call(document.querySelectorAll(sel), function (x) { return x.textContent.trim() === text; })[0]; };
    var item = is('[role="menuitem"]', label), btn = is('[class*="-ToolbarContainer"] [role="button"],[class*="-ToolbarContainer"] button', 'Publish');
    if (item) return item.click();
    if (!btn || !tries) return note('Press <b>Publish</b> once more, it won\'t ask again.', true);
    if (btn.getAttribute('aria-expanded') !== 'true') btn.click();
    setTimeout(function () { pressPublish(label, tries - 1); }, 60);
  }
  window.addEventListener('click', guard, true);
  window.addEventListener('keydown', guard, true);

  /* ================= 4. IT'S LIVE ================= */
  /* Every build writes content/live.json: a fingerprint (TT.rev) of each post on the site. Once the
     fingerprint of what was just saved shows up there, the new version is really online. */
  var KEY = 'tt_live', wait = null, saved = 0, touched = 0;
  CMS.registerEventListener({ name: 'preSave', handler: function (e) {
    var d = e.entry.get('data'), b = d.get('body'), x = expandCodes(b), now = TT.nowET(), today = now.slice(0, 10), day = String(d.get('date') || '').slice(0, 10);
    if (b && x !== b) d = d.set('body', x);
    // no time picked = it goes up right now: note when, so posts from one day stay in order (started before midnight, published after it = the last one of its day)
    if (e.entry.get('newRecord') && !d.get('time') && day && day <= today) d = d.set('time', day === today ? now.slice(11) : '23:59');
    return d;
  } });
  CMS.registerEventListener({ name: 'postSave', handler: function (e) {
    var d = e.entry.get('data').toJS();
    var job = { rev: TT.rev(d), title: String(d.title || '').trim(), date: String(d.date || '').slice(0, 10), time: d.time || '', at: Date.now(), isNew: !!e.entry.get('newRecord') };
    saved = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(job)); } catch (x) {}
    follow(job);
  } });
  /* After saving a new post the CMS empties the form and moves on to the post's own page. In Safari it
     sometimes asks "Are you sure you want to leave this page?" on the way, and a "Cancel" there ends in
     a second copy of the post. If nothing was typed or clicked since the save, nothing can get lost. */
  var askUser = window.confirm;
  ['pointerdown', 'keydown'].forEach(function (n) { window.addEventListener(n, function () { touched = Date.now(); }, true); });
  window.confirm = function (text) { return saved > touched && /leave this page/i.test(text) ? true : askUser.call(window, text); };
  CMS.registerEventListener({ name: 'postUnpublish', handler: function () { closeBar(); } });   // deleted again: nothing to wait for
  function bar(html, state) { var b = $('tt-live'); b.className = state; $('tt-live-text').innerHTML = html; $('tt-live-share').innerHTML = ''; document.body.classList.toggle('tt-live-on', !!state); }
  function closeBar() { clearTimeout(wait); bar('', ''); try { localStorage.removeItem(KEY); } catch (e) {} }
  function follow(job) {
    clearTimeout(wait);
    if (!TT.isUp(job)) { bar('<b>📅 Scheduled.</b> It goes up by itself on ' + esc(TT.fmtDue(job)) + ' (Boston time). To change that, open the post again.', 'on'); try { localStorage.removeItem(KEY); } catch (e) {} return; }
    bar('<b>🍀 Saved.</b> Putting it on the site, usually 1 to 2 minutes…', 'on busy');
    (function look() {
      fetch('/content/live.json?' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }).then(function (j) {
        var slug = (j.posts || {})[job.rev];
        if (slug) return live(job, slug);
        if (Date.now() - job.at > 6e5) return bar('<b>Your post is saved</b>, but it isn\'t on the site after 10 minutes. Open tatumtime.net to check. If it still isn\'t there, tell your tech friend.', 'on slow');
        wait = setTimeout(look, 8000);
      });
    })();
  }
  function live(job, slug) {
    var url = location.origin + '/post/' + slug + '/', u = encodeURIComponent(url), t = encodeURIComponent(job.title + ' - Tatum Time');
    bar('<b>✅ ' + (job.isNew ? 'It\'s live!' : 'Your changes are live!') + '</b> ' + esc(job.title), 'on live');
    try { localStorage.removeItem(KEY); } catch (e) {}
    var row = $('tt-live-share');
    [['View post', url], ['Facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + u], ['Threads', 'https://www.threads.net/intent/post?text=' + t + '%20' + u], ['X', 'https://twitter.com/intent/tweet?text=' + t + '&url=' + u]]
      .forEach(function (x) { var a = el('a', '', x[0]); a.href = x[1]; a.target = '_blank'; a.rel = 'noopener'; row.appendChild(a); });
    var c = el('button', '', 'Copy link'); c.type = 'button'; c.onclick = function () { copy(url, c); }; row.insertBefore(c, row.children[1]);
    if (navigator.share) { var s = el('button', '', 'Share…'); s.type = 'button'; s.onclick = function () { navigator.share({ title: job.title, url: url }).catch(function () {}); }; row.insertBefore(s, row.children[2]); }
  }
  $('tt-live-x').onclick = closeBar;
  try { var left = JSON.parse(localStorage.getItem(KEY) || 'null'); if (left && Date.now() - left.at < 6e5) follow(left); } catch (e) {}   // page reloaded while waiting

  /* ================= 5. PHOTOS ================= */
  /* Every photo stays in the GitHub repo for good, so it goes up as a WebP of at most 1600 x 2000: Dan's
     first 54 bigger ones would have been 12 MB instead of 77. (What readers download is smaller still:
     build-images.js makes those copies.) Safari can't write WebP, there it's a JPG. */
  var MAX_W = 1600, MAX_H = 2000, FINE = 150 * 1024, BIG = 600 * 1024;
  var WEB = /\.(jpe?g|png|gif|webp|avif|svg)$/i, mb = function (n) { return n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; };
  function note(html, bad) {
    var box = $('tt-notes'), n = el('div', 'tt-note-pop' + (bad ? ' bad' : ''), html), x = el('button', '', '✕'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.onclick = function () { n.remove(); };
    n.appendChild(x); box.appendChild(n); setTimeout(function () { n.remove(); }, bad ? 30000 : 9000);
  }
  /* plain lowercase names: macOS screenshots carry invisible characters that break links. Names every
     phone repeats (image.jpg) get the time added, or the second one would ask to replace the first. */
  function cleanName(name, ext) {
    var base = fold(name).replace(/\.[^.]*$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '');
    if (!base || /^(image|img|photo|picture|screenshot|download|unnamed|untitled|unknown)(-?\d{1,3})?$/.test(base)) base = (base || 'photo') + '-' + stamp();
    return base + '.' + ext;
  }
  function stamp() { return new Date().toISOString().slice(0, 19).replace(/\D/g, ''); }
  /* A name that is taken gets the time added too. The CMS would offer to replace the old photo, which
     changes it in older posts as well - and browsers keep the old one for months anyway. */
  function freeName(f) {
    if (!f) return f;
    return fetch('/images/uploads/' + encodeURIComponent(f.name), { method: 'HEAD', cache: 'no-store' }).then(function (r) {
      return r.ok ? new File([f], f.name.replace(/(\.[^.]+)$/, '-' + stamp() + '$1'), { type: f.type }) : f;
    }).catch(function () { return f; });
  }
  function readImage(file) {
    return new Promise(function (ok, no) { var i = new Image(), u = URL.createObjectURL(file); i.onload = function () { ok({ i: i, done: function () { URL.revokeObjectURL(u); } }); }; i.onerror = function () { URL.revokeObjectURL(u); no(new Error('unreadable')); }; i.src = u; });
  }
  function canvas(w, h2) { var c = document.createElement('canvas'); c.width = w; c.height = h2; var x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; return { c: c, x: x }; }
  function blobOf(c, type, q) { return new Promise(function (ok) { c.toBlob(ok, type, q); }); }
  function shrink(file, img) {
    var W = img.naturalWidth, H = img.naturalHeight, k = Math.min(1, MAX_W / W, MAX_H / H), w = Math.round(W * k), h2 = Math.round(H * k), from = img, fw = W, fh = H;
    while (fw > w * 2) { fw = Math.round(fw / 2); fh = Math.round(fh / 2); var half = canvas(fw, fh); half.x.drawImage(from, 0, 0, fw, fh); from = half.c; }   // halving keeps small text readable
    var a = canvas(w, h2); a.x.drawImage(from, 0, 0, w, h2);
    var seeThrough = false;
    if (!/\.jpe?g$/i.test(file.name)) { var px = a.x.getImageData(0, 0, w, h2).data; for (var i = 3; i < px.length; i += 4 * 7) if (px[i] < 250) { seeThrough = true; break; } }
    return blobOf(a.c, 'image/webp', seeThrough ? .9 : .85).then(function (b) {
      if (b && b.type === 'image/webp') return { b: b, ext: 'webp' };
      if (seeThrough) return { b: b, ext: 'png' };   // what Safari answers with
      return blobOf(a.c, 'image/jpeg', .88).then(function (j) { return { b: j, ext: 'jpg' }; });
    });
  }
  /* resolves to the file to upload, or null when it can't be used (and says why) */
  function prepare(file) {
    var name = file.name || 'photo', ext = (name.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase(), shown = '<b>' + esc(name.length > 40 ? name.slice(0, 37) + '…' : name) + '</b>';
    var refuse = function (why) { note(shown + ' ' + why, true); return null; };
    if (/^video\//.test(file.type) || /^(mp4|mov|avi|mkv|webm|m4v)$/.test(ext)) return Promise.resolve(refuse('is a video. Put it on YouTube and paste the link on its own line instead.'));
    if (!/^image\//.test(file.type) && !WEB.test(name) && !/^(heic|heif|jxl|tiff?|bmp)$/.test(ext)) return Promise.resolve(refuse('isn\'t a photo.'));
    var same = function () { return new File([file], cleanName(name, ext === 'jpeg' ? 'jpg' : ext), { type: file.type }); };
    if (ext === 'svg') return Promise.resolve(same());
    return firstBytes(file).then(function (head) {
      var heic = /^[\s\S]{4}ftyp(hei|hev|mif1|msf1)/.test(head), web = WEB.test(name) && !heic;   // iPhone photos are often HEIC inside, whatever the name says
      return readImage(file).then(function (r) {
        if (web && (ext === 'gif' || file.size <= (/^(webp|avif)$/.test(ext) ? BIG : FINE))) { r.done(); return same(); }   // small already, or moving
        return shrink(file, r.i).then(function (s) {
          r.done(); if (!s.b) throw new Error('no picture came out');
          if (web && s.b.size > file.size * .85) return same();   // not worth it
          if (file.size > BIG) note('📸 ' + shown + ' went from ' + mb(file.size) + ' to ' + mb(s.b.size) + '. It looks the same on the site.');
          return new File([s.b], cleanName(name, s.ext), { type: s.b.type });
        }).catch(function () { r.done(); return web ? same() : refuse('couldn\'t be turned into a JPG here. ' + AS_JPG); });
      }, function () {
        return refuse(web ? 'can\'t be opened, so nobody would see it on the site. Save it again as a JPG and upload that one.' : 'is a ' + (heic ? 'HEIC' : esc(ext.toUpperCase()) || 'photo') + ' file, and most browsers can\'t show those. ' + AS_JPG);
      });
    });
  }
  var AS_JPG = 'On a Mac: open it in Preview, choose File > Export, pick JPEG, and upload that one.';
  function firstBytes(file) { return file.slice(0, 16).arrayBuffer().then(function (b) { return String.fromCharCode.apply(null, new Uint8Array(b)); }).catch(function () { return ''; }); }
  window.addEventListener('change', function (e) {
    var input = e.target;
    if (!input || input.type !== 'file' || input.ttReady || !input.files || !input.files.length || !window.DataTransfer || !(input.closest && input.closest('.nc-fileUploadButton'))) { if (input) input.ttReady = false; return; }
    e.stopImmediatePropagation();
    document.body.classList.add('tt-busy');
    Promise.all(Array.prototype.map.call(input.files, function (f) { return prepare(f).then(freeName); })).then(function (files) {
      var dt = new DataTransfer(); files.forEach(function (f) { if (f) dt.items.add(f); });
      document.body.classList.remove('tt-busy');
      if (!dt.files.length) { input.value = ''; return; }
      input.files = dt.files; input.ttReady = true;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }).catch(function (x) { console.error(x); document.body.classList.remove('tt-busy'); input.ttReady = true; input.dispatchEvent(new Event('change', { bubbles: true })); });
  }, true);

  /* ---- start ---- */
  try { if (innerWidth < 800 && !localStorage.getItem('cms.right-pane')) localStorage.setItem('cms.right-pane', 'none'); } catch (e) {}   // phones start with the form, not the preview
  if ($('tt-bref')) $('tt-bref').href += new Date().getFullYear() + (new Date().getMonth() >= 9 ? 1 : 0) + '.html';
  function route() { document.body.classList.toggle('tt-list', /^#\/collections\/blog\/?($|\?|search|filter)/.test(location.hash)); if (document.body.classList.contains('tt-list')) drawCard(); }
  window.addEventListener('hashchange', route);
  var tab = document.querySelector('.tt-tab[data-pane="tt-pane-game"]'); if (tab) tab.addEventListener('click', drawGameTab);
  var launcher = $('tt-toolkit-btn'); if (launcher) launcher.addEventListener('click', function () { if (tab && tab.classList.contains('active')) drawGameTab(); });
  route();
  window.ttTools = { check: check, games: G, loadGames: loadGames, loadBox: loadBox, recapBody: recapBody, recapTitle: recapTitle, expandCodes: expandCodes, lineText: lineText, current: draft };   // for tests
})();
