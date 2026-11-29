/** Exercise the actual contest page with synthetic auth and storage in Chromium. */
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwind from '@tailwindcss/postcss';
import { chromium } from 'playwright';

const fixture = `
import { createRoot } from 'react-dom/client';
import { OverlayProvider } from 'overlay-kit';
import { AlertProvider } from './src/lib/alert';
import ContestPage from './src/app/contests/[id]/page';
createRoot(document.getElementById('root')).render(<OverlayProvider><AlertProvider><ContestPage /></AlertProvider></OverlayProvider>);
`;

const modules = {
  'next-navigation': `
    export const useParams = () => ({ id: 'contest-1' });
    export const usePathname = () => '/contests/contest-1';
    export const useSearchParams = () => new URLSearchParams(location.search);
    export const useRouter = () => ({ push() {}, replace() {} });
    export const notFound = () => { throw Error('Unexpected missing page'); };
  `,
  auth: `
    export const useAuth = () => ({
      user: { id: window.viewer },
      profile: { full_name: '가상 참가자', student_id: '2211' },
    });
  `,
  sdk: `
    const contest = {
      id: 'contest-1', host_id: 'organizer', title: '가상 대회', description: '',
      starts_at: null, ends_at: '2030-11-30T09:00:00Z', is_open: true,
      participation_mode: 'team', team_min_size: 2, team_max_size: 4, lifecycle_status: 'published',
      fields: [{ id: 'idea', type: 'text', label: '아이디어 소개', required: true }],
    };
    const team = { id: 'team-a', contest_id: contest.id, name: '가상 참가 팀', captain_id: 'member-1', kind: 'formed' };
    const members = ['member-1', 'member-2'].map(user_id => ({
      user_id, team_id: team.id, contest_id: contest.id, registration_status: 'confirmed',
    }));
    const channel = { on() { return this; }, subscribe() { return this; } };
    export const supabase = {
      auth: { getSession: async () => ({ data: { session: null } }) },
      channel: () => channel, removeChannel: async () => {},
      rpc: async name => ({ data: name === 'contest_server_time' ? '2030-11-29T00:00:00Z' : null, error: null }),
      from(table) {
        const filters = {};
        let single = false;
        let method = 'read';
        let payload;
        const query = {};
        for (const op of ['select','order','limit','range','in','abortSignal']) query[op] = () => query;
        query.eq = (name, value) => { filters[name] = value; return query; };
        for (const op of ['insert', 'update']) query[op] = value => { method = op; payload = value; return query; };
        function result() {
          if (method !== 'read') {
            window.writes.push({ table, method, filters, payload });
            const earlier = JSON.parse(localStorage.getItem('submission') || 'null');
            const row = { ...earlier, ...payload, submitted_at: '2030-11-29T00:00:0' + (earlier ? '2' : '1') + 'Z' };
            localStorage.setItem('submission', JSON.stringify(row));
            return { data: row, error: null };
          }
          const rows = {
            contests: [contest], contest_teams: [team], contest_team_members: members,
            contest_submissions: [JSON.parse(localStorage.getItem('submission') || 'null')].filter(Boolean),
          }[table]?.filter(row => Object.entries(filters).every(([key, value]) => row[key] === value)) || [];
          return { data: single ? rows[0] || null : rows, error: null };
        }
        query.single = query.maybeSingle = () => { single = true; return Promise.resolve(result()); };
        query.then = (yes, no) => Promise.resolve(result()).then(yes, no);
        return query;
      },
    };
  `,
};

const bundle = await build({
  stdin: { contents: fixture, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, write: false, outfile: 'fixture.js', platform: 'browser', jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' },
  loader: { '.css': 'empty' },
  plugins: [{ name: 'contest-fixture', setup(build) {
    build.onResolve({ filter: /^(next\/navigation|(?:@\/lib\/|\.\/)(supabase|useAuth))$/ }, ({ path }) => ({
      path: path === 'next/navigation' ? 'next-navigation' : path.endsWith('/supabase') ? 'sdk' : 'auth',
      namespace: 'fixture',
    }));
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({
      contents: modules[path as keyof typeof modules],
    }));
  } }],
});
const stylesheet = async (filename: string) => (await postcss([tailwind()]).process(await readFile(filename, 'utf8'), { from: resolve(filename) })).css;
const css = await stylesheet('src/app/globals.css') + await stylesheet('src/components/contests/contest-workspace.css');
const output = process.env.CBGPU_CONTEST_PROOF_DIR || '/tmp/cbgpu-team-submission-browser';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 960 }, reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://contest.fixture') return route.abort();
      if (url.pathname === '/fixture.js') return route.fulfill({ contentType: 'application/javascript', body: bundle.outputFiles[0].text });
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body:
        `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${css}</style><body><main class="p-4"><div id="root"></div></main><script>window.writes=[];window.viewer=new URLSearchParams(location.search).get('viewer')</script><script src="/fixture.js"></script></body></html>` });
      return route.abort();
    });
    await page.goto('https://contest.fixture/?viewer=member-1');
    const answer = page.locator('#answer-idea');
    const form = page.locator('form').filter({ has: answer });
    await form.getByRole('heading', { name: '가상 참가 팀' }).waitFor({timeout:7000}).catch(async error => { console.error(errors, await page.locator('body').innerText()); throw error; });
    assert.equal(await form.getByRole('heading', { name: '참가자 정보' }).count(), 0);
    assert.equal(await form.getByText('학번 (선택)', { exact: true }).count(), 0);
    await answer.fill('팀의 첫 제출');
    await form.getByRole('button', { name: '팀으로 제출하기' }).click();
    await form.getByText('제출 완료', { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => (window as any).writes), [{
      table: 'contest_submissions', method: 'insert', filters: {},
      payload: { contest_id: 'contest-1', team_id: 'team-a', user_id: 'member-1', participant_name: '가상 참가 팀', student_id: '', answers: { idea: '팀의 첫 제출' } },
    }]);

    await page.goto('https://contest.fixture/?viewer=member-2');
    await form.getByText('제출 완료', { exact: true }).waitFor();
    assert.equal(await answer.inputValue(), '팀의 첫 제출');
    await answer.fill('다른 확정 팀원이 수정');
    await form.getByRole('button', { name: '수정 내용 다시 제출하기' }).click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('submission') || '{}').answers?.idea === '다른 확정 팀원이 수정');
    assert.deepEqual(await page.evaluate(() => (window as any).writes), [{
      table: 'contest_submissions', method: 'update', filters: { contest_id: 'contest-1', team_id: 'team-a' },
      payload: { participant_name: '가상 참가 팀', answers: { idea: '다른 확정 팀원이 수정' } },
    }]);
    await page.screenshot({ path: output + '/team-submission-' + width + '.png' });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS team submission and another confirmed member's edit at ${width}px`);
  }
} finally {
  await browser.close();
}
