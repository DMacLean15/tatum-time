/* Tatum Time shared helpers - ONE copy used by the build scripts (Node:
   require('./js/shared.js')) and the browser (<script src="/js/shared.js"> ->
   window.TT). Keep it plain ES2017, no module syntax, no dependencies.
   Changing slugify() or imgVariant() changes live URLs - don't, unless every
   old URL is redirected. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TT = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  /* HTML-escape for text and attribute values */
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }

  /* post/category/player URL slugs. slice() runs AFTER the trim on purpose: a
     long title can end in '-' and live URLs already depend on that. */
  function slugify(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60) || 'post';
  }

  /* 'Oct 24, 2026' from ISO (2026-10-24) or a legacy string (Oct 24, 2026) */
  function fmtDisplayDate(s) {
    s = String(s || ''); const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    const d = iso ? new Date(+iso[1], +iso[2]-1, +iso[3]) : new Date(s);
    if (isNaN(d)) return s;
    return MON[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  }

  /* the clock in Boston, 'YYYY-MM-DD HH:MM' (the build server runs on UTC), and today's date there */
  function nowET(now) {
    const parts = {};
    new Intl.DateTimeFormat('en-US', { timeZone:'America/New_York', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' })
      .formatToParts(now || new Date()).forEach(function (x) { parts[x.type] = x.value; });
    return parts.year + '-' + parts.month + '-' + parts.day + ' ' + parts.hour + ':' + parts.minute;
  }
  function todayET(now) { return nowET(now).slice(0, 10); }

  /* a post dated after today (Boston time) is not on the site yet.
     No date / a legacy date string = always on it. */
  function isPublished(dateStr, now) {
    const pd = String(dateStr || '').slice(0,10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(pd)) return true;
    return pd <= todayET(now);
  }

  /* Scheduled posts. `date` and `time` ("19:30") are Boston time. No time = as soon as the day
     starts. dueAt: the moment a post goes up, in ms (0 = no usable date, always up). */
  function timeOf(p) {
    const t = String((p && p.time) || '').match(/^(\d{1,2}):(\d{2})/);
    return t && +t[1] < 24 && +t[2] < 60 ? ('0' + t[1]).slice(-2) + ':' + t[2] : '';
  }
  function dueAt(p) {
    const d = String((p && p.date) || '').slice(0, 10), t = timeOf(p) || '00:00', utc = Date.parse(d + 'T' + t + ':00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(utc)) return 0;
    const summer = utc + 4 * 36e5;   // Boston is 4 hours behind UTC in summer, 5 in winter
    return nowET(new Date(summer)) === d + ' ' + t ? summer : summer + 36e5;
  }
  function isUp(p, now) { return dueAt(p) <= (now ? +now : Date.now()); }
  /* 'Tue, Jan 5 at 7:30 PM' or 'Tue, Jan 5, as soon as the day starts' (the year only when it's another one) */
  function fmtDue(p) {
    const at = new Date(dueAt(p)), o = { timeZone:'America/New_York', weekday:'short', month:'short', day:'numeric' };
    if (nowET(at).slice(0, 4) !== todayET().slice(0, 4)) o.year = 'numeric';
    return at.toLocaleDateString('en-US', o) + (timeOf(p) ? ' at ' + at.toLocaleTimeString('en-US', { timeZone:'America/New_York', hour:'numeric', minute:'2-digit' }).replace(/\s/g, ' ') : ', as soon as the day starts');
  }

  /* WebP copies made at deploy by build-images.js:
     /images/uploads/<name>.<ext>  ->  /images/uploads/_v/<name>-<ext>-<w>.webp
     (ext lowercased as written, so photo.jpg and photo.png never collide).
     96 = avatars/tiny thumbs, 480 = cards and lists, 1200 = heroes and article photos.
     Root files: only /dan.jpg, at 96 and 192 -> /_v/dan-jpg-96.webp, /_v/dan-jpg-192.webp.
     Anything else comes back unchanged. Copies exist only for photos used by a
     published post, so always keep the original as an onerror fallback. */
  const VARIANT_WIDTHS = [96, 480, 1200];
  const ROOT_VARIANTS = { 'dan.jpg': [96, 192] };
  function imgVariant(src, w) {
    src = String(src == null ? '' : src);
    const m = src.match(/^\/?images\/uploads\/([^\/?#]+)\.(jpe?g|png|webp|avif)$/i);
    if (m) return VARIANT_WIDTHS.indexOf(+w) >= 0 ? '/images/uploads/_v/' + m[1] + '-' + m[2].toLowerCase() + '-' + w + '.webp' : src;
    const r = src.match(/^\/?([^\/?#]+)\.(jpe?g|png)$/i);
    if (r && ROOT_VARIANTS[(r[1] + '.' + r[2]).toLowerCase()] && ROOT_VARIANTS[(r[1] + '.' + r[2]).toLowerCase()].indexOf(+w) >= 0)
      return '/_v/' + r[1].toLowerCase() + '-' + r[2].toLowerCase() + '-' + w + '.webp';
    return src;
  }

  /* YouTube links (and bare YouTube URLs) in a post -> embedded player.
     A start time in the link (?t=170, &t=2m50s, ?start=170) is kept. */
  function youtubeId(url) { const m = (url||'').match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/); return m ? m[1] : null; }
  function youtubeStart(url) {
    const m = String(url || '').match(/[?&#](?:t|start)=(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?(?:&|#|$)/i);
    return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
  }
  function ytEmbed(id, start) { return '<div class="yt-embed"><iframe src="https://www.youtube.com/embed/' + id + (start ? '?start=' + start : '') + '" title="YouTube video player" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen loading="lazy"></iframe></div>'; }
  function embedYouTube(html) {
    html = String(html || '');
    html = html.replace(/<a[^>]*href="([^"]*(?:youtube\.com|youtu\.be)[^"]*)"[^>]*>.*?<\/a>/gi, function (full, href) { const u = href.replace(/&amp;/g,'&'), id = youtubeId(u); return id ? ytEmbed(id, youtubeStart(u)) : full; });
    html = html.replace(/(^|[\s>])((?:https?:\/\/)?(?:www\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)[A-Za-z0-9_\-?=&;%.]+)/gi, function (full, pre, url) { const u = url.replace(/&amp;/g,'&'), id = youtubeId(u); return id ? pre + ytEmbed(id, youtubeStart(u)) : full; });
    return html.replace(/<p>\s*(<div class="yt-embed">[\s\S]*?<\/div>)\s*<\/p>/gi, '$1');
  }

  /* standalone photos -> <figure> with a caption: the alt text, else the title
     (the editor used to offer both boxes). Auto-filled file names never count. */
  function captionImages(html) {
    const read = function (img, name) {
      const m = img.match(new RegExp('\\b' + name + '="([^"]*)"', 'i')), v = m ? m[1].trim() : '';
      return /\.(jpe?g|png|gif|webp|avif)$/i.test(v) ? '' : v;
    };
    return String(html || '').replace(/<p>\s*(<img[^>]*>)\s*<\/p>/gi, function (_, img) {
      const cap = read(img, 'alt') || read(img, 'title');
      return cap ? '<figure>' + img + '<figcaption>' + cap + '</figcaption></figure>' : '<figure>' + img + '</figure>';
    });
  }

  /* ==stat== shorthand -> green stat tag */
  function pill(html) { return String(html || '').replace(/==([^=]+)==/g, '<span class="stat-pill">$1</span>'); }

  /* the photo on top of a post: the Hero Photo field, else the first photo in the
     article (one on its own line wins over one inside a paragraph) */
  const ALONE = /<p>\s*<img[^>]*\bsrc="([^"]+)"[^>]*>\s*<\/p>/i;
  function heroOf(image, html) {
    if (image && String(image).trim()) return String(image).trim();
    const m = String(html || '').match(ALONE) || String(html || '').match(/<img[^>]*\bsrc="([^"]+)"[^>]*>/i);
    return m ? m[1] : '';
  }

  /* The article the way readers see it: green stat tags, embedded videos, captions,
     lazy photos, the box score button. ONE function for the homepage reader (app.js),
     the post pages (build-pages.js) and the editor's preview (admin/tools.js), so all
     three always agree. p = {html, image, gameLink}; attrs(src) may return replacement
     attributes for a photo (smaller copies), or nothing to leave it as it is. */
  function articleHtml(p, attrs) {
    let body = embedYouTube(pill(p.html));
    // a first photo that serves as the hero comes out of the text, so it isn't shown twice
    if (!String(p.image || '').trim()) {
      const m = body.match(ALONE);
      if (m && m[1] === heroOf('', p.html)) body = body.replace(m[0], '');
    }
    body = captionImages(body).replace(/<img\b(?![^>]*\bloading=)/gi, '<img loading="lazy" decoding="async" ');
    if (attrs) body = body.replace(/<img\b([^>]*?)\bsrc="([^"]+)"/gi, function (m, pre, src) { const a = attrs(src.replace(/&amp;/g, '&')); return a ? '<img' + pre + a : m; });
    const gl = String(p.gameLink || '').trim();
    if (/^https?:\/\//i.test(gl)) body += '<a class="game-link" href="' + esc(gl) + '" target="_blank" rel="noopener">📊 See full game stats here ↗</a>';
    return body;
  }

  /* Which part of a photo stays in view when it's cropped to a banner, as [x, y] from 0 to 1.
     "50% 23%" = where the photo was dragged to in the editor. "Center" is what the editor saves
     when nobody moves anything, so it means automatic: near the top, where the faces are. The
     other words come from the old list of choices ("Middle" is the real middle).
     auto = how far down "automatic" looks, for frames that need another value. */
  function focusXY(v, auto) {
    const y = auto == null ? .15 : auto, at = String(v || '').match(/^(\d{1,3})% (\d{1,3})%$/);
    if (at) return [Math.min(1, at[1] / 100), Math.min(1, at[2] / 100)];
    switch (String(v || '').toLowerCase()) {
      case 'top': return [.5, 0];
      case 'middle': return [.5, .5];
      case 'bottom': return [.5, 1];
      case 'left': return [0, y];
      case 'right': return [1, y];
      default: return [.5, y];
    }
  }
  function focusPos(v) { return focusXY(v).map(function (n) { return Math.round(n * 100) + '%'; }).join(' '); }

  /* Which post gets the big homepage spot (posts = newest first): always the newest,
     unless a post is held there until a day that hasn't passed yet (pinUntil). */
  function featuredIndex(posts) {
    const today = todayET(), i = posts.findIndex(function (p) { const d = String(p.pinUntil || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= today; });
    return i < 0 ? 0 : i;
  }

  /* '26-'27 for any day from October 2026 to September 2027 */
  function seasonLabel(now, shift) {
    const d = now || new Date(), end = d.getFullYear() + (d.getMonth() >= 9 ? 1 : 0) + (shift || 0);
    return "'" + String(end - 1).slice(2) + "-'" + String(end).slice(2);
  }

  /* ---- one game from ESPN's game summary file ----
     The final score plus every Celtic who played, best game first. "Best" is Game
     Score, John Hollinger's one-number rating of a box score line. null when the
     file has no Boston box score (yet). Used by the fan vote and the editor. */
  function boxScore(j) {
    const comp = ((j && j.header && j.header.competitions) || [])[0] || {}, sides = comp.competitors || [];
    const isBos = function (x) { return !!(x && x.team && x.team.abbreviation === 'BOS'); };
    const bos = sides.filter(isBos)[0], opp = sides.filter(function (x) { return !isBos(x); })[0];
    const boxes = (j && j.boxscore && j.boxscore.players) || [], box = boxes.filter(isBos)[0];
    const sheet = box && box.statistics && box.statistics[0];
    if (!bos || !opp || !sheet) return null;
    const type = (comp.status && comp.status.type) || {}, L = sheet.labels || sheet.names || [];
    const num = function (v) { const n = parseInt(v, 10); return isNaN(n) ? 0 : n; };
    const pair = function (v) { const p = String(v || '').split('-'); return [num(p[0]), num(p[1])]; };
    const players = (sheet.athletes || []).filter(function (a) { return a && a.athlete && !a.didNotPlay && (a.stats || []).length; }).map(function (a) {
      const v = {}; L.forEach(function (k, i) { v[k] = a.stats[i]; });
      const fg = pair(v.FG), tp = pair(v['3PT']), ft = pair(v.FT);
      const p = { name: a.athlete.displayName || '', min: num(v.MIN), pts: num(v.PTS), reb: num(v.REB), ast: num(v.AST), stl: num(v.STL), blk: num(v.BLK), fg: fg, tp: tp, ft: ft };
      p.rate = +(p.pts + .4 * fg[0] - .7 * fg[1] - .4 * (ft[1] - ft[0]) + .7 * num(v.OREB) + .3 * num(v.DREB) + p.stl + .7 * p.ast + .7 * p.blk - .4 * num(v.PF) - num(v.TO)).toFixed(1);
      return p;
    }).sort(function (a, b) { return b.rate - a.rate || b.min - a.min; });
    const roster = function (b) { return ((((b || {}).statistics || [])[0] || {}).athletes || []).map(function (a) { return (a.athlete && a.athlete.displayName) || ''; }).filter(Boolean); };
    return {
      id: String((j.header && j.header.id) || ''), date: comp.date || '', done: !!type.completed, detail: type.shortDetail || '',
      home: bos.homeAway === 'home', bos: num(bos.score), opp: num(opp.score), oppName: opp.team.name || opp.team.displayName || '',
      players: players, names: boxes.reduce(function (all, b) { return all.concat(roster(b)); }, [])
    };
  }
  /* a player's night in up to n short pieces: ['18 PTS', '11 REB', '6 AST', '4 BLK'] */
  function statBits(p, n) {
    const bits = [p.pts + ' PTS'];
    if (p.reb) bits.push(p.reb + ' REB');
    if (p.ast) bits.push(p.ast + ' AST');
    const extra = [[p.stl, 'STL'], [p.blk, 'BLK']].filter(function (x) { return x[0] >= 2; }).sort(function (a, b) { return b[0] - a[0]; }).map(function (x) { return x.join(' '); });
    if (p.tp[0] >= 3) extra.push(p.tp.join('/') + ' 3PT');
    if (p.fg[1]) extra.push(p.fg.join('/') + ' FG');
    if (bits.length === 1 && !p.pts && !extra.length) extra.push(p.min + ' MIN');
    return bits.concat(extra).slice(0, n || 4);
  }

  /* one team's line in ESPN's standings: { wins: 25, losses: 8, playoffSeed: 1, streak: 13, Home: '14-2', ... },
     or null before the season's first game. (ESPN's /teams/bos has the same numbers, but browsers
     aren't allowed to read that one any more: no CORS header, seen on Jan 1, 2027.) */
  function standingOf(json, abbr) {
    let row = null; const out = {};
    (function walk(n) {
      ((n.standings && n.standings.entries) || []).forEach(function (e) { if (e.team && e.team.abbreviation === abbr) row = e; });
      (n.children || []).forEach(walk);
    })(json || {});
    ((row && row.stats) || []).forEach(function (x) { out[x.name] = x.value != null ? x.value : x.displayValue; });
    return out.wins + out.losses > 0 ? out : null;
  }

  /* Short fingerprint of everything in a post that shows on the site. The build lists one per
     post in content/live.json; the editor compares it with what it just saved, to know when
     the new version is really online. Spacing doesn't count (YAML refolds long headlines). */
  function rev(p) {
    const s = ['title', 'emoji', 'category', 'date', 'time', 'image', 'imageFocus', 'gameLink', 'pinUntil', 'body'].map(function (k) {
      const v = String(p[k] == null ? '' : p[k]).replace(/\s+/g, ' ').trim(); return /^(date|pinUntil)$/.test(k) ? v.slice(0, 10) : v;
    }).join('\n');
    let a = 5381, b = 52711;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a, 33) ^ c; b = Math.imul(b, 31) + c | 0; }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }

  /* ---- player names ----
     Matching is accent-tolerant ("Gonzalez" = "González"), with or without Jr./Sr. */
  const ACC = { a:'aáàäâã', e:'eéèëê', i:'iíìïî', o:'oóòöôõ', u:'uúùüû', n:'nñ', c:'cç' };
  function bareName(s) { return String(s || '').replace(/,?\s+(jr\.?|sr\.?|ii|iii|iv)$/i, ''); }
  function namePat(s) {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').split('').map(function (ch) {
      const lo = ch.toLowerCase();
      if (ACC[lo]) return '[' + (ch === lo ? ACC[lo] : ACC[lo].toUpperCase()) + ']';
      return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('');
  }
  function fullPat(name) { return namePat(bareName(name)) + '(?:,?\\s+(?:Jr|Sr)\\.?|\\s+(?:II|III|IV))?'; }

  /* link the first mention of each player's full name to his page, players = [{name, slug}]
     (never inside a link, heading, caption, embed or tag). The editor's preview runs this too,
     so no lookbehind: browsers from before 2023 can't read it. */
  function linkPlayers(html, players) {
    if (!players || !players.length) return html;
    const names = players.map(p => fullPat(p.name));
    const re = new RegExp('(^|[^\\p{L}\\p{N}])(' + names.slice().sort((a, b) => b.length - a.length).join('|') + ')(?![\\p{L}\\p{N}])', 'giu');
    const left = players.map((p, i) => ({ slug: p.slug, re: new RegExp('^' + names[i] + '$', 'iu') }));
    let skip = 0;
    return html.split(/(<[^>]*>)/).map(function (part) {
      const t = part.match(/^<(\/?)(a|h[1-6]|figcaption|script|style|iframe|button|code|pre)\b/i);
      if (t) { skip += t[1] ? -1 : 1; if (skip < 0) skip = 0; return part; }
      if (part[0] === '<' || skip) return part;
      return part.replace(re, function (m, before, name) {
        const i = left.findIndex(x => x.re.test(name));
        return i < 0 ? m : before + '<a class="pl-link" href="/player/' + left.splice(i, 1)[0].slug + '/">' + name + '</a>';
      });
    }).join('');
  }

  /* plain text of rendered HTML: no tags, entities decoded, ==stat== markers unwrapped */
  const ENT = { amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ', rsquo:"'", lsquo:"'", ldquo:'"', rdquo:'"', hellip:'...', mdash:'-', ndash:'-', middot:'·' };
  function plainText(html) {
    return String(html || '')
      .replace(/<(script|style|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/?(?:strong|em|b|i|u|s|a|mark|code|small|sup|sub|abbr)\b[^>]*>/gi, '')   // inline tags: no gap ("<b>Name</b>." -> "Name.")
      .replace(/<[^>]+>/g, ' ')
      .replace(/==([^=]+)==/g, '$1')
      .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (m, e) {
        if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1); try { return String.fromCodePoint(n); } catch (x) { return ' '; } }
        return ENT[e.toLowerCase()] != null ? ENT[e.toLowerCase()] : ' ';
      })
      .replace(/\s+/g, ' ').trim();
  }

  /* minutes to read at ~200 words a minute (never 0) */
  function readMins(html) {
    return Math.max(1, Math.round(plainText(html).split(' ').filter(Boolean).length / 200));
  }

  /* first ~n characters as clean text, cut at a word boundary, '...' if cut.
     Prose only: paragraphs and list items (not score boxes, grade badges or
     headings), bare URLs dropped. Returns PLAIN text - escape it before use. */
  function excerpt(html, n) {
    n = n || 160;
    html = String(html || '');
    const prose = (html.match(/<(p|li)\b[^>]*>[\s\S]*?<\/\1>/gi) || []).join(' ');
    const clean = s => plainText(s).replace(/(?:https?:\/\/|www\.)\S+/gi, ' ').replace(/\s+/g, ' ').trim();
    const t = clean(prose) || clean(html);
    if (t.length <= n) return t;
    let cut = t.slice(0, n);
    const sp = cut.lastIndexOf(' ');
    if (t[n] !== ' ' && sp > n * 0.6) cut = cut.slice(0, sp);
    return cut.replace(/[\s,;:.\-]+$/, '') + '...';
  }

  /* the page title is the only h1: an h1 in a post body becomes h2 (attributes
     kept). h2-h6 are left alone - Dan's ## subheadings are styled as h2. */
  function shiftHeadings(html) {
    return String(html || '').replace(/<(\/?)h1(?=[\s>\/])/gi, '<$1h2');
  }

  return { esc, slugify, fmtDisplayDate, nowET, todayET, isPublished, timeOf, dueAt, isUp, fmtDue, VARIANT_WIDTHS, imgVariant,
           embedYouTube, captionImages, readMins, excerpt, shiftHeadings, plainText,
           pill, heroOf, articleHtml, focusXY, focusPos, featuredIndex, seasonLabel, boxScore, statBits, standingOf, rev,
           bareName, namePat, fullPat, linkPlayers };
});
