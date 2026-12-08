#!/usr/bin/env node
// CV extraction: read your CV (PDF / .md / .txt) from documents/, save its plain text,
// and print the contact details and skills it can find. Claude then turns that text into
// cv.md and config/profile.yml with your confirmation (see modes/cv-intake.md).
//
//   npm run cv                      # every file in documents/
//   npm run cv -- documents/me.pdf  # one file
//   npm run cv -- --profile asha    # the CV files in profiles/asha/ (output: data/cv-text/asha/)

import fs from 'node:fs';
import path from 'node:path';
import { ROOT, DATA } from './lib/store.mjs';

const argv = process.argv.slice(2);
const pi = argv.indexOf('--profile');
const PROFILE = pi >= 0 ? argv.splice(pi, 2)[1] : null;
const OUT = path.join(DATA, 'cv-text', ...(PROFILE ? [PROFILE] : []));

async function pdfText(file) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), isEvalSupported: false }).promise;
  const pages = [];
  const links = new Set();
  for (let n = 1; n <= doc.numPages; n++) {
    const pg = await doc.getPage(n);
    for (const an of await pg.getAnnotations().catch(() => [])) if (an.url) links.add(an.url.replace(/^mailto:/, ''));
    const content = await pg.getTextContent();
    let line = '';
    let lastY = null;
    const lines = [];
    for (const item of content.items) {
      const y = Math.round(item.transform?.[5] ?? 0);
      if (lastY !== null && Math.abs(y - lastY) > 2) {
        lines.push(line.trim());
        line = '';
      }
      line += item.str + (item.hasEOL ? '' : ' ');
      lastY = y;
    }
    lines.push(line.trim());
    pages.push(lines.filter(Boolean).join('\n'));
  }
  // Links hidden behind words like "Mail" or "LinkedIn" only exist as annotations.
  return pages.join('\n\n') + (links.size ? `\n\nLinks:\n${[...links].join('\n')}` : '');
}

async function extract(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.pdf') return pdfText(file);
  if (['.md', '.txt', '.markdown'].includes(ext)) return fs.readFileSync(file, 'utf8');
  return null;
}

const SKILLS = [
  'Python', 'TypeScript', 'JavaScript', 'Java', 'Go', 'Rust', 'C++', 'SQL', 'PyTorch', 'TensorFlow', 'JAX',
  'LangChain', 'LangGraph', 'LlamaIndex', 'CrewAI', 'AutoGen', 'OpenAI', 'Anthropic', 'Claude', 'Hugging Face',
  'Transformers', 'RAG', 'LLM', 'Agents', 'MCP', 'Fine-tuning', 'LoRA', 'vLLM', 'Vector', 'Pinecone', 'FAISS',
  'Chroma', 'Weaviate', 'FastAPI', 'Flask', 'Django', 'Node.js', 'React', 'Next.js', 'Docker', 'Kubernetes',
  'AWS', 'GCP', 'Azure', 'Spark', 'Airflow', 'MLflow', 'Kafka', 'PostgreSQL', 'MongoDB', 'Redis', 'NLP',
  'Computer Vision', 'Machine Learning', 'Deep Learning', 'Prompt Engineering', 'Evals',
];

function facts(text) {
  const find = (re) => text.match(re)?.[0] || null;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return {
    email: find(/[\w.+-]+@[\w-]+\.[\w.-]+/),
    phone: find(/(\+?\d[\d\s-]{8,}\d)/),
    linkedin: find(/(https?:\/\/)?(www\.)?linkedin\.com\/in\/[\w-]+/i),
    github: find(/(https?:\/\/)?(www\.)?github\.com\/[\w-]+/i),
    skills: SKILLS.filter((s) => new RegExp(`(^|[^A-Za-z])${esc(s)}($|[^A-Za-z])`, 'i').test(text)),
  };
}

const docsDir = PROFILE ? path.join(ROOT, 'profiles', PROFILE) : path.join(ROOT, 'documents');
const inputs = argv.length
  ? argv.map((p) => path.resolve(p))
  : fs.existsSync(docsDir)
    ? fs.readdirSync(docsDir)
        .filter((f) => !f.startsWith('.') && f !== 'README.md' && !(PROFILE && /^(cv\.md|profile\.yml|answers\.yml)$/.test(f)) && /\.(pdf|md|txt|markdown)$/i.test(f))
        .map((f) => path.join(docsDir, f))
    : [];

if (!inputs.length) {
  console.error(`Put the CV (PDF, .md or .txt) in ${path.relative(ROOT, docsDir)}/ and run again.`);
  process.exit(1);
}

fs.mkdirSync(OUT, { recursive: true });
for (const file of inputs) {
  const text = await extract(file).catch((e) => {
    console.error(`  ${path.basename(file)}: ${e.message}`);
    return null;
  });
  if (!text) {
    console.log(`- ${path.basename(file)}: skipped (use PDF, .md or .txt; scanned image PDFs have no text)`);
    continue;
  }
  const out = path.join(OUT, `${path.basename(file, path.extname(file))}.txt`);
  fs.writeFileSync(out, text);
  const f = facts(text);
  console.log(`- ${path.basename(file)} -> ${path.relative(ROOT, out)} (${text.length} chars)`);
  for (const [k, v] of Object.entries(f)) console.log(`    ${k}: ${Array.isArray(v) ? v.join(', ') || '-' : v || '-'}`);
}
console.log(`\nNext: ask Claude to "run cv intake${PROFILE ? ` for ${PROFILE}` : ''}" (modes/cv-intake.md) to build profiles/<name>/cv.md and profile.yml.`);
