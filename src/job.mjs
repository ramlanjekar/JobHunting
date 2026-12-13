#!/usr/bin/env node
// Per-job documents: the folder that /deep-research, /tailor-cv and /cover-letter write into.
//
//   npm run job -- prepare <job> [--profile p] [--no-track] [--company X --role Y]
//        make data/profiles/<p>/jobs/<folder>/ with job.md (the posting and its description) and move the job
//        into your applications (Evaluated), noting the folder there
//   npm run job -- build <job> [cv|cover|all]     compile cv.tex / cover-letter.tex to PDF and check it
//   npm run job -- text <job> [cv|cover]          print a built PDF's text, the way an ATS reads it
//   npm run job -- list                           prepared jobs and which documents each has
//   npm run job -- path <job>                     print the job's folder
//
// <job> is a found-job id (412), an application id (a7), the posting link, or a prepared folder's name.
// --keywords "python, pytorch, rag" on build: report which of them the PDF's text contains.
import fs from 'node:fs';
import path from 'node:path';
import { loadProfile, resolveProfileName } from './lib/profile.mjs';
import { trackFromPipeline } from './tracker.mjs';
import { useProfile, readTsv, writeTsv, nextId, today } from './lib/store.mjs';
import {
  DOCS, findJob, prepareJob, existingFolder, listFolders, docStatus, buildTex, pdfText, atsCheck, baseCvTex, texEngine,
} from './lib/jobfolder.mjs';

function opts(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      o[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    } else o._.push(argv[i]);
  }
  return o;
}

function addApp(job, profile) {
  const apps = readTsv('applications');
  const app = {
    id: nextId(apps), date: today(), company: job.company, role: job.role, status: 'Evaluated', location: job.location || '',
    salary: '', url: job.url || '', notes: '', updated: today(), profile,
  };
  apps.push(app);
  writeTsv('applications', apps);
  return app;
}

function folderOf(ref, name) {
  const job = findJob(ref, name);
  const dir = job.folder || existingFolder(job, name);
  if (!dir) throw new Error(`No folder yet for ${job.role} at ${job.company}. Run \`npm run job -- prepare ${ref}\` first.`);
  return dir;
}

async function main() {
  const [cmd = 'list', ...rest] = process.argv.slice(2);
  const o = opts(rest);
  if (!['prepare', 'build', 'text', 'list', 'path'].includes(cmd)) {
    console.log('Commands: prepare <job> | build <job> [cv|cover|all] | text <job> [cv|cover] | list | path <job>');
    return;
  }
  const name = resolveProfileName(typeof o.profile === 'string' ? o.profile : undefined);
  useProfile(name);

  switch (cmd) {
    case 'prepare': {
      const profile = loadProfile(name);
      const job = findJob(o._[0], name, { company: o.company, role: o.role, location: o.location });
      const r = await prepareJob(job, name, { track: !o['no-track'], trackFromPipeline, addApp });
      const rel = path.relative(process.cwd(), r.dir) || r.dir;
      console.log(`Folder: ${rel}`);
      console.log(`Job: ${job.role} at ${job.company}${job.location ? ` (${job.location})` : ''}`);
      console.log(r.jd.chars ? `Description: ${r.jd.chars} characters (${r.jd.from})` : `Description: none (${r.jd.why}). Paste it into ${DOCS.job}, under "Job description".`);
      if (r.app) console.log(`Tracker: application #${r.app.id}, ${r.app.status}`);
      const base = baseCvTex(profile);
      console.log(base ? `Base CV: ${path.relative(process.cwd(), base) || base}` : `Base CV: none yet (profiles/${name}/resume.tex, or candidate.resume_tex in profile.yml). /tailor-cv creates one from cv.md.`);
      console.log(`LaTeX: ${texEngine()?.name || 'none installed (PDFs need tectonic or TeX Live; the .tex files are still written)'}`);
      break;
    }
    case 'build': {
      const profile = loadProfile(name);
      const dir = folderOf(o._[0], name);
      const which = o._[1] || 'all';
      const targets = [
        ['cv', DOCS.cv, Number(profile.data?.documents?.cv_pages) || 1],
        ['cover', DOCS.cover, 1],
      ].filter(([k, f]) => (which === 'all' || which === k) && fs.existsSync(path.join(dir, f)));
      if (!targets.length) throw new Error(`Nothing to build in ${dir}: no ${which === 'cover' ? DOCS.cover : which === 'cv' ? DOCS.cv : `${DOCS.cv} or ${DOCS.cover}`}.`);
      const keywords = typeof o.keywords === 'string' ? o.keywords.split(',').map((s) => s.trim()).filter(Boolean) : [];
      let bad = 0;
      for (const [kind, file, maxPages] of targets) {
        const { pdf, engine } = buildTex(path.join(dir, file));
        const info = await pdfText(pdf);
        const c = atsCheck(info, { maxPages, name: profile.candidate.full_name, email: profile.candidate.email, keywords: kind === 'cv' ? keywords : [] });
        console.log(`${path.basename(pdf)}: ${info.pages} page(s), built with ${engine}${c.ok ? ', checks passed' : ''}`);
        c.problems.forEach((p) => console.log(`  ! ${p}`));
        if (keywords.length && kind === 'cv') console.log(`  keywords in text: ${c.found.length}/${keywords.length}${c.missing.length ? `; missing: ${c.missing.join(', ')}` : ''}`);
        if (!c.ok) bad++;
      }
      if (bad) process.exitCode = 2;
      break;
    }
    case 'text': {
      const dir = folderOf(o._[0], name);
      const file = path.join(dir, o._[1] === 'cover' ? DOCS.coverPdf : DOCS.cvPdf);
      if (!fs.existsSync(file)) throw new Error(`${path.basename(file)} is not built yet. Run \`npm run job -- build ${o._[0]}\`.`);
      const { pages, text } = await pdfText(file);
      console.log(`[${pages} page(s)]\n${text}`);
      break;
    }
    case 'list': {
      const rows = listFolders(name);
      if (!rows.length) { console.log('No prepared jobs yet. Run `npm run job -- prepare <job id>`.'); break; }
      for (const f of rows) {
        const s = docStatus(f.dir);
        const mark = (v, label) => (v ? `${label}${v === true ? '' : `(${v})`}` : `-`);
        console.log(`${f.name.padEnd(48)}  ${mark(s.research, 'research')}  ${mark(s.cv, 'cv')}  ${mark(s.cover, 'cover')}`);
      }
      break;
    }
    case 'path':
      console.log(folderOf(o._[0], name));
      break;
  }
}

main().catch((e) => {
  console.error(`Error: ${e.message}`);
  process.exit(1);
});
