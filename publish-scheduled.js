/* Puts scheduled posts on the site at their day and time (Boston).
   Run by GitHub: .github/workflows/publish-scheduled.yml. No npm packages.

   The build leaves out every post whose time hasn't come (TT.isUp), so somebody has to start
   a new build at that moment. This does it with an EMPTY commit: Cloudflare sees the push and
   rebuilds, and the post is on the site a minute or two later.

   GitHub starts its timed jobs late, in this repo by 6 to 9 hours, so this never counts on
   being started on the minute. It's started by every save in the editor and about once an hour,
   and if a post is due within the next 5.5 hours it WAITS for it (a job may run for 6).
   Only the newest run waits: an older one stops when it sees that a newer one is waiting too. */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const TT = require('./js/shared.js');
const { parseFile } = require('./build-posts.js');

const DIR = path.join('content', 'posts'), BRANCH = process.env.GITHUB_REF_NAME || 'main';
const MINUTE = 6e4, WINDOW = 5.5 * 60 * MINUTE, LOOK = 5 * MINUTE;
const BOT = ['-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com'];
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const boston = ms => TT.nowET(new Date(ms));

/* every post with the moment it goes up, read from the newest version on GitHub */
function look() {
  git('fetch', '--depth=1', 'origin', BRANCH);
  git('reset', '--hard', 'FETCH_HEAD');
  const posts = fs.readdirSync(DIR).filter(f => /\.md$/i.test(f)).map(f => parseFile(fs.readFileSync(path.join(DIR, f), 'utf8').replace(/^\uFEFF/, '')))
    .filter(p => p && p.title).map(p => ({ title: p.title, at: TT.dueAt(p) }));
  return { posts, pushed: +git('log', '-1', '--format=%ct') * 1000 };
}

/* is a newer run of this job waiting already? (up for two minutes = not one of the quick ones) */
async function newerRun(now) {
  const e = process.env;
  if (!e.GITHUB_TOKEN || !e.GITHUB_RUN_NUMBER) return false;
  const r = await fetch(`${e.GITHUB_API_URL}/repos/${e.GITHUB_REPOSITORY}/actions/workflows/publish-scheduled.yml/runs?status=in_progress&per_page=50`,
    { headers: { authorization: 'Bearer ' + e.GITHUB_TOKEN, accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error('GitHub answered ' + r.status);
  return ((await r.json()).workflow_runs || []).some(x => x.run_number > +e.GITHUB_RUN_NUMBER && now - Date.parse(x.run_started_at) > 2 * MINUTE);
}

async function run(t) {
  const start = t.now(); let trouble = 0, byHand = t.rebuild;
  for (;;) {
    try {
      const { posts, pushed } = look(), now = t.now();
      // due, and nothing was pushed since: the site hasn't been rebuilt with it
      const due = posts.filter(p => p.at <= now && p.at > pushed);
      if (due.length || byHand) {
        const msg = due.length ? 'Publish scheduled post' + (due.length > 1 ? 's' : '') + ': ' + due.map(p => p.title).join('; ') : 'Rebuild the site (started by hand)';
        git(...BOT, 'commit', '--allow-empty', '-m', msg);
        git('push', 'origin', 'HEAD:' + BRANCH);   // refused if Dan saved something this second: look again
        t.log(boston(now) + ' pushed: ' + msg);
        trouble = 0; byHand = false;
        continue;
      }
      const next = posts.filter(p => p.at > now).sort((a, b) => a.at - b.at)[0];
      if (!next) return t.log(boston(now) + ' nothing is scheduled.');
      if (next.at - start > WINDOW) return t.log(boston(now) + ' next up: "' + next.title + '" on ' + boston(next.at) + '. A later run takes care of it.');
      const newer = await t.newer(now).catch(e => { t.log('(no list of runs: ' + e.message + ')'); return false; });
      if (newer) return t.log(boston(now) + ' a newer run is waiting for "' + next.title + '".');
      t.log(boston(now) + ' waiting for "' + next.title + '", due ' + boston(next.at));
      trouble = 0;
      await t.sleep(Math.min(LOOK, next.at + 3000 - now));
    } catch (e) {
      if (++trouble > 5) throw e;
      t.log(boston(t.now()) + ' trying again in 20 seconds: ' + String(e.stderr || e.message).trim());
      await t.sleep(20000);
    }
  }
}

if (require.main === module) run({ now: Date.now, sleep: ms => new Promise(ok => setTimeout(ok, ms)), newer: newerRun, log: s => console.log(s), rebuild: process.env.REBUILD === 'true' })
  .catch(e => { console.error(e); process.exitCode = 1; });
else module.exports = { run };
