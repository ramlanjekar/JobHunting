// The dashboard's applier agent: `claude -p --agent job-applier` (Haiku) on one job's tab, with only the tools
// it needs. It gets the job from the posting to a filled form, checks each step, may fix that platform's
// script, and never sends (its tools cannot: `submit` needs --yes, which its prompt forbids, and the runner
// re-reads the page itself before deciding anything). Config: `agent:` in config/apply.yml.
import { spawn } from 'node:child_process';
import { ROOT, loadYaml } from '../../src/lib/store.mjs';
import { resolveCli } from '../../src/lib/claude.mjs';

export function agentConfig() {
  const a = loadYaml('config/apply.yml', { optional: true })?.agent || {};
  return { mode: a.dashboard || 'always', model: a.model || 'haiku', budget: Number(a.max_budget_usd ?? 0.5), timeoutMs: Number(a.timeout_s ?? 600) * 1000 };
}

const ALLOWED = [
  'Bash(node src/apply.mjs *)', 'Bash(node --check *)', 'Bash(npm test*)', 'Bash(cp src/apply/platforms/*)', 'Bash(rm data/agent-scratch/*)',
  'Read', 'Grep', 'Glob',
  'Edit(src/apply/platforms/**)', 'Write(src/apply/platforms/**)', 'Edit(.claude/skills/job-apply/platforms/**)', 'Write(data/agent-scratch/**)',
];

/** The JSON report at the end of the agent's answer, or null. */
export function parseReport(text) {
  const s = String(text || '');
  const fence = [...s.matchAll(/```json\s*([\s\S]*?)```/g)].at(-1)?.[1];
  if (fence) { try { return JSON.parse(fence); } catch { /* fall through */ } }
  const end = s.lastIndexOf('}');
  for (let i = s.lastIndexOf('{', end); i >= 0; i = i > 0 ? s.lastIndexOf('{', i - 1) : -1) {
    try { const o = JSON.parse(s.slice(i, end + 1)); if (o && typeof o === 'object' && o.status) return o; } catch { /* earlier brace */ }
  }
  return null;
}

/** Run the applier on one job. Resolves { report, text, cost } or rejects with a readable error. */
export function runApplier({ profile, jobId, company, title, source = '', extra = '' }, { env = process.env } = {}) {
  const cfg = agentConfig();
  const cli = resolveCli(env);
  if (!cli) return Promise.reject(new Error('the Claude CLI was not found (set JH_CLAUDE_CLI)'));
  const prompt = `Profile: ${profile}. Job: ${jobId} (${company} | ${title}), found on: ${source || 'unknown'}. Its tab is open in the apply window.
Fill the application as your instructions say and end with the JSON report. ${extra}`.trim();
  const args = ['-p', '--agent', 'job-applier', '--model', cfg.model, '--output-format', 'json', '--permission-mode', 'dontAsk',
    '--allowedTools', ...ALLOWED, '--max-budget-usd', String(cfg.budget), '--no-session-persistence', '--strict-mcp-config'];
  return new Promise((resolve, reject) => {
    const child = spawn(cli, args, { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'], env });
    let out = ''; let err = '';
    const timer = setTimeout(() => { child.kill('SIGTERM'); reject(new Error(`the applier took more than ${cfg.timeoutMs / 1000}s`)); }, cfg.timeoutMs);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', (code) => {
      clearTimeout(timer);
      let j = null;
      try { j = JSON.parse(out); } catch { /* not JSON */ }
      const text = j?.result ?? out;
      if (code !== 0 && !j) return reject(new Error(`the applier exited ${code}: ${(err || out).trim().split('\n').at(-1) || ''}`));
      resolve({ report: parseReport(text), text: String(text).slice(-4000), cost: j?.total_cost_usd ?? null });
    });
    child.stdin.end(prompt);
  });
}
