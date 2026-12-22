// The Claude Code CLI, headless and with no tools, for judgment calls the scripts cannot make (fit scoring,
// src/lib/fit.mjs), and the posting text it judges.
//
// Environment:
//   JH_CLAUDE_CLI         path to the `claude` executable (default: `claude` on PATH, then the Claude desktop
//                         app's bundled CLI). JH_SOFTCHECK_CLI, its old name, still works.
//   JH_CLAUDE_TIMEOUT_MS  per-call timeout (default 300000)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fetchText, BROWSER_UA } from './http.mjs';
import { htmlToText } from './html.mjs';

export const clip = (s, n) => (s.length > n ? `${s.slice(0, n)}\n[... cut at ${n} characters]` : s);
const oneLine = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// ---------- the job text ----------
export async function fetchJobText(url, { gapMs } = {}) {
  const html = await fetchText(url, { timeoutMs: 20000, retries: 1, headers: { 'user-agent': BROWSER_UA }, ...(gapMs > 0 ? { gapMs } : {}) });
  const noScripts = String(html).replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, (m) => {
    // JSON-LD JobPosting often carries the full description on JS-rendered boards.
    const ld = m.match(/^<script[^>]*application\/ld\+json[^>]*>([\s\S]*)<\/script>$/i);
    if (!ld) return ' ';
    try { const d = JSON.parse(ld[1]); const jp = [].concat(d).find((x) => x?.['@type'] === 'JobPosting'); return jp?.description ? `<div>${jp.description}</div>` : ' '; } catch { return ' '; }
  });
  return htmlToText(noScripts);
}

// ---------- the CLI ----------
const isExec = (f) => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; } };

/** The claude executable: JH_CLAUDE_CLI (or JH_SOFTCHECK_CLI), `claude` on PATH, then the desktop app's bundled CLI. */
export function resolveCli(env = process.env) {
  if (env.JH_CLAUDE_CLI || env.JH_SOFTCHECK_CLI) return env.JH_CLAUDE_CLI || env.JH_SOFTCHECK_CLI;
  // Windows: the native installer gives claude.exe (spawn cannot run npm's claude.cmd shim without a shell).
  const names = process.platform === 'win32' ? ['claude.exe'] : ['claude'];
  for (const dir of String(env.PATH || '').split(path.delimiter).filter(Boolean)) {
    for (const n of names) { const f = path.join(dir, n); if (isExec(f)) return f; }
  }
  const extra = [path.join(os.homedir(), '.claude', 'local'), path.join(os.homedir(), '.local', 'bin')];
  for (const d of extra) for (const n of names) { const f = path.join(d, n); if (isExec(f)) return f; }
  const base = path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude-code');
  try {
    const versions = fs.readdirSync(base).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    for (const v of versions) {
      for (const build of fs.readdirSync(path.join(base, v))) {
        const f = path.join(base, v, build, 'claude.app', 'Contents', 'MacOS', 'claude');
        if (isExec(f)) return f;
      }
    }
  } catch { /* no desktop app */ }
  return null;
}

/**
 * Run `claude -p` with no tools; prompt on stdin. Resolves with the model's answer text.
 * model: any --model value (haiku, sonnet, a full id); effort: --effort (low | medium | high).
 */
export function runClaude(prompt, { env = process.env, model = '', effort = '', timeoutMs = 0, signal } = {}) {
  if (signal?.aborted) return Promise.reject(new Error('stopped'));
  const cli = resolveCli(env);
  if (!cli) return Promise.reject(new Error('Claude Code CLI not found (set JH_CLAUDE_CLI)'));
  const timeout = timeoutMs || Number(env.JH_CLAUDE_TIMEOUT_MS) || 300000;
  const args = ['-p', '--output-format', 'json', '--tools', '', '--strict-mcp-config', '--no-session-persistence'];
  if (model) args.push('--model', model);
  if (effort) args.push('--effort', effort);
  return new Promise((resolve, reject) => {
    let out = '';
    let err = '';
    const child = spawn(cli, args, { stdio: ['pipe', 'pipe', 'pipe'], env, cwd: os.tmpdir() });
    const t = setTimeout(() => { child.kill('SIGTERM'); reject(new Error(`Claude CLI timed out after ${Math.round(timeout / 1000)}s`)); }, timeout);
    // Stop: kill the call at once instead of waiting for its answer.
    const onAbort = () => { clearTimeout(t); child.kill('SIGTERM'); reject(new Error('stopped')); };
    signal?.addEventListener('abort', onAbort, { once: true });
    child.on('close', () => signal?.removeEventListener('abort', onAbort));
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(t); reject(new Error(`Could not run the Claude CLI (${e.code || e.message})`)); });
    child.on('close', (code) => {
      clearTimeout(t);
      let res;
      try { res = JSON.parse(out); } catch { return reject(new Error(`Claude CLI exited ${code}: ${oneLine(err || out).slice(0, 200) || 'no output'}`)); }
      if (res.is_error || code !== 0) return reject(new Error(`Claude CLI error: ${oneLine(res.result || err).slice(0, 200) || `exit ${code}`}`));
      resolve(String(res.result ?? ''));
    });
    child.stdin.end(prompt);
  });
}

