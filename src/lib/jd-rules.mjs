// Description rules (2026-12-11, v5): drop a job only when its description states, as a firm requirement,
// something the candidate cannot meet. Soft wording ("preferred", "ideally", a soft section heading), an
// alternative path ("or equivalent"), negation, or a statement about someone else (the company, the team,
// a degree's length) keeps the job. Every drop carries its evidence sentence. Built to never drop a good job:
// letting a bad job through is accepted.
// Tested on 70 jobs labelled by Haiku and 193 adversarial cases from three Sonnet audit rounds
// (test/jd-rules.test.mjs, test/fixtures/jd-rules-cases.json).
//
// Each rule also takes the person's facts (personFacts in profile.mjs) and never drops a job for something they can
// meet; a fact missing from their profile keeps the job. Without a person the defaults apply.
// Defaults fit a candidate with 0 full-time years (internships only), joining months after the posting,
// an Indian citizen in India (needs a visa abroad), working in English.
// RULES[name](job) takes { text, title, location, region: 'india'|'world', workplace, lang }; `lang` is the
// description's detected language (anything but 'english' drops it), computed outside this module.
// Applied by the dashboard when it builds its lists (src/lib/hardfilters.mjs), each rule switchable there.

// toleranceYears 2 (user's choice 2026-12-11): "0-2", "2+" and "2-5 years" are kept; 3+ years is dropped (4+ when the posting hedges).
export const CANDIDATE = { years: 0, toleranceYears: 2 };

// ---------- text ----------
export function clean(html) {
  return String(html || '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;|&rsquo;|&lsquo;/g, "'")
    .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&ndash;|&#8211;/g, '–').replace(/&mdash;|&#8212;/g, '—')
    .replace(/<(br|\/p|\/li|\/h\d|\/div|li|p|h\d)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*/g, '\n')
    .trim();
}
export const units = (t) =>
  t.split(/\n|(?<=[.!?;])\s+(?=[A-Z0-9*•\-])|\s[•·▪●]\s|\s\*\s|\s-\s(?=[A-Z])/).map((s) => s.trim()).filter((s) => s.length > 3);

// Wording that makes a requirement soft. Shared by all rules.
export const SOFT = /\b(prefer|preferred|preferably|preferable|not strictly|not essential|not a dealbreaker|exceptions can be made|can apply too|still reach out|hire for (attitude|potential)|we value|preference|nice[- ]to[- ]have|good[- ]to[- ]have|bonus|a plus|plus point|advantage\w*|desirable|desired|would be (great|helpful|nice)|helpful|optional|not required|not mandatory|not necessary|not needed|isn'?t (required|needed|necessary)|no need|not a (must|blocker|requirement)|welcome[ds]?|an asset|big pro|appreciated|valued|differentiator|nice thing|encourag\w*|consider(ed)? all|may be considered|we hire on skill|will train|we train|hungry learner)\b/i;
export const NEGATED = /\b(not|no|never|isn'?t|aren'?t|don'?t|doesn'?t|without)\b/i;

// ---------- 1. experience ----------
const WORDNUM = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15 };
const NUM = '(\\d{1,2}(?:\\.\\d)?|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen)';
const num = (s) => (String(s).toLowerCase() in WORDNUM ? WORDNUM[String(s).toLowerCase()] : parseFloat(s));
const YRS = '(?:\\(\\d{1,2}\\)\\s*)?(?:\\+\\s*)?(?:years?|yrs?)\\b'; // allows "three (3) years"
const EXP_WORD = /\b(experience|exp\b|expertise|worked|working|industry|professional|hands[- ]on|track record|background|in (the )?(field|role|industry|domain)|as an?\b|building|developing|designing|programming|coding|shipping|leading)/i;
// The number is about someone or something else.
const NOT_CANDIDATE = /\b(for (more than|over|nearly|almost) (\d+|a) (years?|decades?)|nearly a decade|has worked|has been|platform that|has been live|serves|every (\w+ )?(years?|yrs?)|(years?|yrs?) thereafter|founded|founders?|we have|we've|we are|we grew|grew from|in just|our (company|team|clients|customers|history|founders|cto|ceo|engineers|mentors)|cto|ceo|mentor you|mentors? (with|who)|who will mentor|engineers with|team (has|with)|since \d{4}|history|legacy|in business|for the (last|past) \d+ years,? (we|our|the company)|over the next|next (\w+ )?(years?|yrs?)|manufacturer|provider|our company|the company (has|was)|company (has|was)|professionals|employees|trusted by|serving|served|clients for|years'? (of )?service|length of service|leave|warranty|contract (term|length|duration|of)|duration|tenure|vesting|residency|years? old|age of|aged|year[- ]old|-year (degree|program|programme|course|contract|bond|commitment)|year (degree|program|programme|course)|bond|commitment|graduat\w*|batch|pass[- ]?outs?|class of|cgpa|gpa|percentage)\b/i;
// Another path in: degree, projects, internships, portfolio, "typically", "or earlier in your career".
const ALTERNATIVE = /\b(or equivalent|equivalent|in lieu|or (an? )?(bachelor|master|phd|ph\.d|degree|b\.?tech|bs|ms|m\.?tech)|or phd|portfolio|github|side[- ]projects?|projects? (count|experience)|academic (or|and|\/) projects?|academic projects?|academic experience|coursework|college|hobby|from school|hackathons?|internships?|open[- ]source|less than the listed|or earlier in your career|serious pocs?|open to 0|for part of|whether professional|or deep|or a strong|or comparable|research experience)\b/i;
// The whole posting is open to freshers / juniors somewhere.
const FRESHER_OK = /\b(freshers?|recent (b\.?tech|b\.?e\.?|graduates?)|(last|final) semester|associate position|months? is enough|fresh graduates?|new grads?|new graduates?|recent graduates?|entry[- ]level|early[- ]career|graduate (program|programme|engineer|trainee|role|scheme)|campus (hire|hiring|recruit\w*)|trainees?|junior (engineer|developer|role|level)|0\s*(?:-|–|—|to)\s*\d+\s*(?:\+\s*)?(?:years?|yrs?)|no (prior |previous )?(work )?experience (is )?(required|needed|necessary)|zero experience|up to \d+ (years?|yrs?)|less than \d+ (years?|yrs?)|under \d+ (years?|yrs?)|0\+? (years?|yrs?)|students?|interns?hip)\b/i;
const TEXT_LENIENT = /\b(less than the listed|candidates with (less|lower) (industry )?experience|lower industry experience|matters? more than (the )?(number of )?years|years (are|is) (just )?a guide|indicative experience|although depth of|depth of (experience|expertise) matters?|we hire on skill|not about (the )?years|open to 0|sde[- ]?(1|i)\b|software engineer i\b)/i;
// Weak leniency: boilerplate or a hedge. The job is dropped only if it asks 3+ years.
const WEAK_LENIENT = /\b(encouraged to apply|don'?t (meet|tick|check) (every|all)|even if you don'?t)\b/i;
const HEDGE = /\b(typical(ly)?|roughly|approximately|around|ideal(ly)?)\b/i;
const JUNIOR_TITLE = /\b(junior|jr\.?|intern|trainee|graduate|entry|fresher|apprentice|associate|l1|sde[- ]?(1|i)\b|engineer[- ]?(1|i)\b|level[- ]?1|l1)\b/i;

/** Minimum years named in one sentence (smallest of its numbers), or null. */
export function minYearsIn(s) {
  const found = [];
  const add = (v) => { if (v >= 0 && v <= 25) found.push(v); };
  for (const m of s.matchAll(new RegExp(`\\b${NUM}\\s*\\+?\\s*(?:-|–|—|to)\\s*${NUM}\\s*${YRS}`, 'gi'))) add(num(m[1]));
  for (const m of s.matchAll(new RegExp(`\\bbetween\\s+${NUM}\\s+and\\s+${NUM}\\s*${YRS}`, 'gi'))) add(num(m[1]));
  for (const m of s.matchAll(new RegExp(`\\b${NUM}\\s*(?:\\+|plus)?\\s*(?:or more\\s+)?${YRS}`, 'gi'))) {
    const before = s.slice(Math.max(0, m.index - 12), m.index);
    if (/(\d|\b(one|two|three|four|five|six|seven|eight|nine|ten))\s*\+?\s*(-|–|—|to|and)\s*$/i.test(before)) continue;
    if (/\b(up to|upto|less than|under|within( the)?( last)?|last|past|max\.?|maximum)\s*$/i.test(before) || /months?\s*(-|–|—|to)\s*$/i.test(before)) { add(0); continue; }
    add(num(m[1]));
  }
  for (const m of s.matchAll(new RegExp(`\\b(?:years? of experience|experience|exp)\\s*(?:required|needed|level)?\\s*[:\\-–]\\s*(?:min\\.?\\s*)?${NUM}(?!\\s*(?:months?|mos?)\\b)`, 'gi'))) add(num(m[1]));
  for (const m of s.matchAll(/\b(\d{2})\s*months?\b/gi)) add(+m[1] / 12);
  for (const m of s.matchAll(/\b(\d)\s*months?\b(?=\s*(of\s+)?(\w+\s+){0,3}(experience|exp\b))/gi)) add(+m[1] / 12); // "9 months of experience"
  if (/\b(you|required|requires|must|minimum|at least)\b/i.test(s)) { if (/\bhalf[- ]a?[- ]?decade\b/i.test(s)) add(5); else if (/\b(a|one|over a|more than a) decade\b/i.test(s)) add(10); }
  return found.length ? Math.min(...found) : null;
}

// A section heading: a short line ending in ":" or a short title-like line with no sentence punctuation.
const SOFT_HEAD = /\b(ideally|ideal(ly)? (you|candidate)|nice[- ]to[- ]haves?|good[- ]to[- ]haves?|preferred|preferably|bonus|plus(es)?|desired|desirable|would be (great|nice|a plus)|stand out|extra credit|may be a (good |great )?fit|might be a (good |great )?fit|we'?d love|it'?d be great|optional|not required)\b/i;
// Naukri's fixed template headings name the real requirements, not wishes.
const ROLE_WORD = /\b(you|your|candidates?|seeking|looking for|hiring|roles?|positions?|track|level|seniority|analyst|engineer|developer|scientist|associate|junior|executive|consultant|professionals?|members?|graduate|experience|exp|yrs?)\b/i;
const RESCUE_BLOCK = /\b(first|past|last|next|kept|consecutive\w*|insurance|coverage|grew|growth|history|bond|warranty|leave|vesting|probation|notice|years? old|aged?|founded|since|ago|every|cgpa|gpa|batch|class of|pass[- ]?outs?|duration|tenure)\b|\d\s*[- ]\s*(year|yr)[- ](degree|program|programme|course|bond|contract|commitment|plan)\b/i;
const REPLACES_YEARS = /\b(or (an? )?(equivalent|comparable)|in lieu|or (an? )?(strong |relevant )?(portfolio|projects?|open[- ]source)|less than the listed|or earlier in your career)\b/i;
const NAUKRI_TEMPLATE_HEAD = /\b(desired|preferred) candidate profile\b/i;
const isHeading = (s) => s.length <= 80 && !/\d\s*\+?\s*(years?|yrs?)\b/i.test(s) && (/:\s*$/.test(s) || (s.length <= 50 && !/[.!?;,]/.test(s) && !/\d/.test(s)));
export function experienceRule(text, title = '', c = CANDIDATE) {
  if (c.years == null) return { drop: false, why: 'their years of experience are not in the profile' };
  const t = clean(text);
  const lenient = t.match(TEXT_LENIENT);
  if (lenient) return { drop: false, why: 'posting is lenient on years', evidence: lenient[0] };
  const fresher = t.match(FRESHER_OK);
  if (fresher) return { drop: false, why: 'open to freshers somewhere in the text', evidence: fresher[0] };
  const reqs = [];
  let lenientMin = Infinity; // years named in soft / alternative sentences: they can only lower the bar
  let softSection = false; // inside a list under "Ideally you'd have:", "Nice to have", "Preferred qualifications"...
  for (const s of units(t)) {
    if (isHeading(s)) { softSection = SOFT_HEAD.test(s) && !NAUKRI_TEMPLATE_HEAD.test(s); continue; }
    if (!/(years?|yrs?|months?|decade)\b/i.test(s) || !EXP_WORD.test(s)) continue;
    if (softSection) { const v = minYearsIn(s); if (v != null) lenientMin = Math.min(lenientMin, v); continue; }
    if (NOT_CANDIDATE.test(s)) continue;
    if (SOFT.test(s)) { const v = minYearsIn(s); if (v != null) lenientMin = Math.min(lenientMin, v); continue; }
    // An alternative path counts only when it comes after the years and carries no years of its own
    // ("3+ years or equivalent projects"), not "degree or equivalent and 5+ years" or "BS + 7 yrs or MS + 5 yrs".
    const alt = s.match(ALTERNATIVE);
    const firstYears = s.search(/\d\s*\+?\s*(years?|yrs?)|\b(one|two|three|four|five|six|seven|eight|nine|ten)\b[^.]{0,6}(years?|yrs?)/i);
    if (alt && (firstYears < 0 || alt.index > firstYears) && minYearsIn(s.slice(alt.index)) == null) { const v = minYearsIn(s); if (v != null) lenientMin = Math.min(lenientMin, REPLACES_YEARS.test(s.slice(Math.max(0, alt.index - 8), alt.index + 40)) && !/\b(degree|bachelor\w*|master\w*|qualifications?|diploma)\b[^.;]{0,15}$/i.test(s.slice(Math.max(0, alt.index - 30), alt.index)) ? 0 : v); continue; } // a path that replaces the years makes the line reachable
    if (/^\W*with (over |more than )?\d+\+? (years|yrs)\b/i.test(s)) continue; // "With 13+ years of experience, we ..."
    const v = minYearsIn(s);
    if (v != null) reqs.push({ v, s, hedged: HEDGE.test(s) });
  }
  if (!reqs.length) return { drop: false, why: 'no hard years requirement' };
  // Rescue: a line skipped above (no experience word, or a "we are"/"graduate" word) or the title may still
  // name a low bar for some role ("We are seeking an Analyst with 1-2 years", "Level 1 Analyst: 1-2 yrs").
  // It can only lower the bar.
  for (const s of [title, ...units(t)]) {
    if (!/(years?|yrs?|months?)\b/i.test(s) || RESCUE_BLOCK.test(s)) continue;
    if (!(/\b(experience|exp|yrs?)\b/i.test(s) || (s.length <= 90 && ROLE_WORD.test(s)))) continue;
    const v = minYearsIn(s); if (v != null) lenientMin = Math.min(lenientMin, v);
  }
  const low = reqs.reduce((a, b) => (b.v < a.v ? b : a));
  const weak = JUNIOR_TITLE.test(title) || WEAK_LENIENT.test(t) || low.hedged;
  const limit = c.years + c.toleranceYears + (weak ? 1 : 0);
  if (lenientMin <= limit) return { drop: false, why: `a lenient line asks only ${lenientMin} years` };
  return low.v > limit
    ? { drop: true, why: `asks ${+low.v.toFixed(1)}+ years${weak ? ` (hedged posting, limit ${limit})` : ''}`, evidence: low.s.slice(0, 300) }
    : { drop: false, why: `asks ${low.v} years, within reach`, evidence: low.s.slice(0, 300) };
}

// ---------- 2. sponsorship / work authorization (jobs outside India only) ----------
const OPEN_INDIA_WORDS = /\b(india|indian|apac|asia|asia[- ]pacific|south asia|worldwide|anywhere|globally|any country|all countries|100\+ countries|eor|deel)\b/i;
const WORKS_FROM_INDIA = (t, location, workplace) => {
  const remote = workplace === 'remote' || /\bremote\b/i.test(location);
  if (remote && OPEN_INDIA_WORDS.test(location)) return true;
  return units(t).some((s) => (/\bremote\b/i.test(s) && OPEN_INDIA_WORDS.test(s)) || (/\b(india|indian|bengaluru|bangalore|pune|hyderabad|mumbai|delhi|chennai|gurgaon|gurugram|noida)\b/i.test(s) && /\b(work from|based in|hire|hires|hiring|entity|contractors?|partner|working remotely|nationals)\b/i.test(s)));
};
const SPONSOR_YES = /\b((full )?relocation and visa (sponsorship|support)|sponsors? (the |a )?(blue card|work visas?|visas?|h-1b)|we sponsor\b|files? the [\w -]{0,25}visa for you|pays? for your visa|visa sponsorship\s*[:\-–]\s*yes|visa sponsorship (is )?(available|provided|offered|possible)|we (will|can|do|may|are able to|are happy to|are open to) (provide |offer )?(visa )?sponsor\w*|sponsorship (is )?(available|provided|offered|possible)|relocation and visa support|visa support (is )?(available|provided|offered))\b/i;
const NO_SPONSOR = [
  /\b(not|unable to|cannot|can't|won't|will not|do not|does not|don't|doesn't|no)\b[^.]{0,40}\b(sponsor|sponsorship)\b/i,
  /\bwithout (the )?(need for |requiring |requirement of )?(current or future |now or in the future |future )?(visa |employer |employment |immigration )?sponsorship\b/i,
  /\b(must|required to|need to|should)\b[^.]{0,30}\b(be )?(a )?(U\.?S\.?|United States|American|Canadian|UK|British|Australian) citizens?\b/i,
  /\b(U\.?S\.?|United States|American) citizenship (is )?(required|mandatory|a requirement)\b/i,
  /\b(active|current|existing)\b[^.]{0,25}\b(security|secret|top secret|TS\/SCI|government|public trust) clearance\b/i,
  /\b(must|required to|able to|ability to)\b[^.]{0,25}\b(obtain|hold|maintain)\b[^.]{0,25}\b(security|secret|top secret|TS\/SCI|government) clearance\b/i,
  /\bvisas? (are |is )?not supported\b|\bnot in a position to support visa|\bcannot assist with visas?|\b(unable to|cannot|can't|do not|don't|won't) (offer|provide) visa support|\bno visa support\b/i,
  /\b(citizens?|green card holders?|PRs?|permanent residents?)\b[^.]{0,25}\bonly\b|\bvisa holders (are )?not (considered|eligible)\b/i,
  /\bmust be (a )?(permanent resident|citizen)\b|\bonly candidates already holding\b[^.]{0,30}\b(work permits?|visas?|authori[sz]ation)\b/i,
];
// Sentences that only look like a refusal.
const SPONSOR_EXCUSE = /\b(interns?|basic qualifications|worry about|fees?|cost of|if you are applying from|entity|sister company|other teams|partner|j-1|blue card|no need for|not need|does not need to be|do not need to be|don'?t need to be|employees do not need|in (your|their) (location|country) of residence|where (you|they) (reside|are located|live)|except|but (we )?(do|will|can) sponsor|cap[- ]exempt|spouse|for contractors|on[- ]site roles|opt|cpt|preferred|a plus|nice to have|not required|no sponsorship (is )?(required|needed)|abroad|outside the (us|u\.s\.|country)|handles)\b/i;
// Someone who may work abroad without a visa is judged by the fit score instead: which country a posting means is often unclear.
const worksAbroad = (person) => !!person?.countries?.some((c) => !/^india$/i.test(c));
export function sponsorshipRule(text, region, location = '', workplace = '', person = null) {
  if (region !== 'world') return { drop: false, why: 'job in India' };
  if (worksAbroad(person)) return { drop: false, why: 'can work abroad without sponsorship' };
  const t = clean(text);
  if (WORKS_FROM_INDIA(t, location, workplace)) return { drop: false, why: 'remote job open to India; no visa needed' };
  const yes = t.match(SPONSOR_YES);
  if (yes && !NEGATED.test(t.slice(Math.max(0, yes.index - 25), yes.index))) return { drop: false, why: 'sponsorship offered', evidence: yes[0] };
  for (const s of units(t)) {
    if (SPONSOR_EXCUSE.test(s)) continue;
    if (NO_SPONSOR.some((re) => re.test(s))) return { drop: true, why: 'no sponsorship / citizenship / clearance required', evidence: s.slice(0, 300) };
  }
  return { drop: false, why: 'nothing stated' };
}

// ---------- 3. language ----------
const LANGS = 'German|French|Spanish|Portuguese|Italian|Dutch|Flemish|Japanese|Korean|Mandarin|Chinese|Cantonese|Polish|Swedish|Danish|Norwegian|Finnish|Arabic|Turkish|Russian|Hebrew|Greek|Czech|Hungarian|Romanian|Vietnamese|Thai|Indonesian|Bahasa|Malay|Ukrainian|Bulgarian|Croatian|Serbian|Slovak|Slovenian|Estonian|Latvian|Lithuanian|Tagalog|Filipino|Catalan|Basque|Afrikaans|Swahili|Persian|Farsi|français|francais|deutsch|español|espanol|italiano|nederlands|português|portugues';
const L = `(${LANGS})`;
const LANG_REQ = new RegExp([
  `\\b(fluent|fluency|native|mother tongue|proficien\\w*|business[- ]level|professional[- ]level|C1|C2|B2|written and spoken|spoken and written|bilingual|maîtrise|kenntnisse)\\b[^.]{0,40}\\b${L}`,
  `\\b${L}\\b[^.]{0,30}\\b(fluent|fluency|native|proficien\\w*|C1|C2|B2|required|mandatory|must|essential|is a must|exigée?|erforderlich)\\b`,
  `\\b(communicate|speak|write|work) in ${L}\\b`,
  `\\b(JLPT|HSK|TOPIK|DELF|DALF|Goethe|TestDaF|DELE)\\b`,
  `\\bdeutschkenntnisse\\b`,
].join('|'), 'i');
// The language belongs to someone else, or is not demanded.
const LANG_OTHER = /\b(tokeni[sz]\w*|segmentation|scripts?|encodings?|unicode|locali[sz]ation|multilingual|dataset|nlp|algorithm|wall|i18n|rtl|customers?|clients?|users?|team|colleagues?|office|entity|product|available in|translated|translation|supported by|encourag\w*|interest in|learning|love|may find|events|partner|market)\b/i;
// A nationality word about a company/market, or "native" about apps, is not a language demand.
const LANG_MASK = new RegExp(`\\b${L}((\\s*(,|and|&)\\s*)${L})*\\s+(HQ|headquarters|parent|company|conglomerate|owners?|founders?|clients?|customers?|markets?|airlines?|airways|bank|tech|team|office|subsidiar\\w*|multinational|MNC|firm|group|brand|government|investors?|partners?|cuisine|holidays?)\\b|\\bnative\\s+(android|ios|mobile|apps?|cloud|code|desktop|integrations?|support|features?|modules?|sdks?|platforms?)\\b`, 'gi');
const LANG_ALIAS = { deutsch: 'german', deutschkenntnisse: 'german', goethe: 'german', testdaf: 'german', français: 'french', francais: 'french', delf: 'french', dalf: 'french', español: 'spanish', espanol: 'spanish', dele: 'spanish', italiano: 'italian', nederlands: 'dutch', flemish: 'dutch', português: 'portuguese', portugues: 'portuguese', jlpt: 'japanese', hsk: 'chinese', mandarin: 'chinese', cantonese: 'chinese', topik: 'korean', filipino: 'tagalog', farsi: 'persian', bahasa: 'indonesian', malay: 'indonesian' };
const langKey = (l) => { const k = String(l).toLowerCase().match(/[\p{L}]+/u)?.[0] || ''; return LANG_ALIAS[k] || k; };
const LANG_NAMED = new RegExp(`(?<![\\p{L}])(${LANGS}|deutschkenntnisse|JLPT|HSK|TOPIK|DELF|DALF|Goethe|TestDaF|DELE)(?![\\p{L}])`, 'giu');
export function languageRule(text, title = '', lang = null, person = null) {
  const known = new Set((person?.languages || []).map(langKey));
  // A sentence naming a language they speak keeps the job, whatever else it names ("German or French").
  const speaks = (s) => [...String(s).matchAll(LANG_NAMED)].some((m) => known.has(langKey(m[0])));
  if (lang && lang !== 'english' && !known.has(langKey(lang))) return { drop: true, why: `description written in ${lang}`, evidence: clean(text).slice(0, 160) };
  const inTitle = title.replace(LANG_MASK, ' ').match(new RegExp(`\\b${L}\\b[^,|()]{0,20}\\b(speak(er|ing)?|native|fluent)\\b|\\b(speak(er|ing)?|native|fluent)\\b[^,|()]{0,20}\\b${L}\\b|\\bAI Trainers? Network\\s*-\\s*${L}\\b`, 'i'));
  if (inTitle && !speaks(title)) return { drop: true, why: 'language in title', evidence: title };
  for (const s0 of units(clean(text))) {
    if (SOFT.test(s0)) continue;
    const s = s0.replace(LANG_MASK, ' ');
    const m = s.match(LANG_REQ);
    if (!m) continue;
    if (LANG_OTHER.test(s.slice(Math.max(0, m.index - 50), m.index + m[0].length + 50))) continue;
    // Language names are capitalised ("polish the UI" is not Polish).
    const name = m[0].match(new RegExp(L, 'i'));
    if (name && !/^[A-ZÀ-Ý]/.test(name[0]) && !/^(français|deutsch|español|italiano|nederlands|português)/i.test(name[0])) continue;
    if (NEGATED.test(s.slice(Math.max(0, m.index - 20), m.index + m[0].length + 25))) continue;
    if (speaks(s)) continue;
    return { drop: true, why: 'needs another language', evidence: s.slice(0, 300) };
  }
  return { drop: false, why: 'English' };
}

// ---------- 4. immediate joiners / short notice ----------
const IMMEDIATE = [
  /\b(only immediate joiners?|immediate joiners? only|immediate joiners? (required|needed|wanted|mandatory)|immediate joining (required|only|mandatory)|must (be able to )?(join|start) immediately|need(ed)? to join immediately|immediately upon offer)\b/i,
  /\bnotice period\b[^.]{0,6}[:\-–]?\s*(immediate( joiners?)?\s*(only)?\s*$|immediate( joiners?)?\s*(only|required|to (1|one|2|two) weeks?|to (15|30) days)|(0|15|30)\s*days?\s*(only|or less|max)|(0|15)\s*(-|–|to)\s*(15|30)\s*days)/i,
  /\bnotice period\b[^.]{0,30}\b(30|15) days or less\b|\bnotice period should not exceed (15|30) days\b|\bimmediate to 15 days\b|\bnotice\s*(period)?\s*[:\-–]\s*(max\.?\s*(0\s*(-|–|to)\s*)?(15|30) days|(0\s*(-|–|to)\s*)?(15|30) days only)\b|\bmax\.? (15|30) days\b/i,
  /\b(join|joining|start)\s+(us\s+|the (company|team)\s+)?(within|in)\s*(7|10|15|20|30)\s*days\b|\bnotice period must be (below|under|less than|within) (15|30) days\b/i,
  /\bimmediate joiners?\b[^.]{0,30}\b(serving notice|can apply|apply)\b/i,
  /\blooking for (an? )?immediate joiners?\b/i,
];
const JOIN_FLEX = /\b(20\d\d|45 days|60 days|90 days|take-home|onboarding|slack|standup|shipping|first pr|flexib\w*|negotia\w*|freshers?|campus|graduat\w*|batch|students?|interns?\w*|college|hold the offer|deferred|defer|contract (role|position)|for the contract|experienced (hires|candidates)|not looking|no need|wait|office flexible|for the \w+ (office|location)|preference|any joining date)\b/i;
const JOIN_FLEX_TEXT = /\b(freshers?|campus|graduating|batch (of )?20\d\d|20\d\d (batch|graduates?|pass[- ]?outs?)|final[- ]year)\b/i;
export function joinerRule(text, person = null) {
  if (person && person.joinNow == null && person.noticeDays == null) return { drop: false, why: 'their joining date is not in the profile' };
  if (person?.joinNow) return { drop: false, why: 'can join immediately' };
  // "notice period of 30 days or less" is fine for someone with a 30-day notice.
  const canMeet = (s) => person?.noticeDays != null && [...s.matchAll(/(\d+)\s*(days?|weeks?|months?)\b/gi)].some((m) => Number(m[1]) * (/^w/i.test(m[2]) ? 7 : /^m/i.test(m[2]) ? 30 : 1) >= person.noticeDays);
  const t = clean(text);
  if (JOIN_FLEX_TEXT.test(t)) return { drop: false, why: 'posting also addresses freshers / students' };
  for (const s of units(t)) {
    if (SOFT.test(s) || JOIN_FLEX.test(s)) continue;
    if (canMeet(s)) continue;
    if (IMMEDIATE.some((re) => re.test(s))) return { drop: true, why: 'joins immediately / within 30 days', evidence: s.slice(0, 300) };
  }
  return { drop: false, why: 'nothing stated' };
}

// ---------- 5. part-time, freelance, hourly gig ----------
const PT_TITLE = /\b(part[- ]time|freelance|freelancer|hourly|gig)\b/i;
const PT_TITLE_OK = /\b(economy|payments?|pay|systems?|onboarding|experience|search|jobs|full[- ]time|marketplace|platform|pipelines?|friendly|culture|workers|batch|newsletter)\b/i;
const PT_DEF = [
  /\b(this|the|it) (is|will be) an? (\w+[ -]){0,3}?(part[- ]time|freelance|hourly|gig)\b/i,
  /\b(role|position|job|opportunity|engagement) (is|will be) (an? )?(\w+[ -]){0,2}?(part[- ]time|freelance)\b/i,
  /\b(job type|employment type|engagement type|type)\s*[:\-–]\s*(part[- ]time|freelance|contract,? part[- ]time)\b/i,
  /\bpart[- ]time job\b|\bfreelance engagement\b|\bpaid per (task|hour)\b|\bpay is per hour\b|\blooking for a freelancer\b|\bgig work\b/i,
  /\b(\d{1,2})\s*(?:-|–|to)?\s*(\d{1,2})?\s*(?:hours?|hrs?)\s*(?:per|a|\/)\s*(week|day)\b/i,
];
const PT_EXCUSE = /\b(salar\w*|base|bounties|overtime|partners|mentoring|pair programming|deep work|meetings|day week|full day|full[- ]time|not (a |an )?(freelance|part[- ]time|gig)|to full[- ]time|convert\w*|also available|alternative|possible|option|for locals|students?|study|employees|basis initially|experience|friendly|valued|salaried|permanent|or full)\b|\/\s*full/i;
export function partTimeRule(text, title = '') {
  if (PT_TITLE.test(title) && !PT_TITLE_OK.test(title)) return { drop: true, why: 'part-time / freelance in title', evidence: title };
  const t = clean(text);
  if (/\b(this is a full[- ]time (role|position|job)|(employment|job) type\s*[:\-–]\s*full[- ]time|salaried,? (permanent|full[- ]time))\b/i.test(t)) return { drop: false, why: 'says full-time' };
  for (const s of units(t)) {
    if (PT_EXCUSE.test(s) || SOFT.test(s)) continue;
    for (const [i, re] of PT_DEF.entries()) {
      const m = s.match(re);
      if (!m) continue;
      if (i === 4) {
        const h = Math.max(+m[1], +(m[2] || 0)) * (m[3].toLowerCase() === 'day' ? 5 : 1);
        if (!(h > 0 && h <= 30)) continue;
        if (/\b(at least|minimum|min\.?|or more)\s*$/i.test(s.slice(0, m.index)) || /more (is )?welcome|or more/i.test(s)) continue;
        if (!/\b(commit\w*|engagement|availability|contract|part[- ]time|hours\s*:)\b/i.test(s)) continue;
        if ((s.match(/\b(hours?|hrs?)\b/gi) || []).length > 1) continue;
      }
      return { drop: true, why: 'part-time / freelance / hourly role', evidence: s.slice(0, 300) };
    }
  }
  return { drop: false, why: 'full-time or not stated' };
}

// ---------- 6. remote, but only for people living elsewhere ----------
const PLACES = 'U\\.?S\\.?A?|United States|America|Canada|U\\.?K\\.?|United Kingdom|Britain|Europe|EU|EEA|EMEA|European Union|Germany|France|Spain|Portugal|Netherlands|Poland|Ireland|Italy|Switzerland|Austria|Sweden|Nordics|LATAM|Latin America|South America|Brazil|Mexico|Argentina|Colombia|Chile|Peru|Philippines|Australia|New Zealand|Japan|Singapore|Israel|Turkey|South Africa|Nigeria|Kenya|Egypt|UAE|Saudi Arabia|Vietnam|Indonesia|Malaysia|Pakistan|Bangladesh|Sri Lanka|Romania|Ukraine|Serbia|Czech Republic|Greece|Hungary|Bulgaria|Croatia|Estonia|Latvia|Lithuania|North America|the Americas|[A-Z][a-z]+ (?:time ?zones?)';
const P = `(the )?(${PLACES})`;
const RESIDE = new RegExp([
  `\\b(must|should|need to|needs to|required to|have to|has to|will need to|candidates? (must|should))\\b[^.]{0,25}\\b(be )?(located|based|residing|reside|live|living|resident|residents|physically (located|present)|be in)\\b[^.]{0,12}\\b(in|within)?\\b\\s*${P}\\b`,
  `\\b(can only hire|only hire|hire remotely in)\\b[^.]{0,40}\\b${P}\\b`,
  `\\bmust be (a )?${P}[ -](resident|based)\\b`,
  `\\b(applicants|candidates)\\b[^.]{0,15}\\b(must be|living in|who (currently )?live in)\\b[^.]{0,10}${P}\\b`,
  `\\bfollowing (countries|locations)\\b[^.]{0,60}\\bonly\\b|\\b(countries|locations) only\\s*:`,
].join('|'), 'i');
const ONLY_PLACE = new RegExp(`\\b(remote|open to candidates|applicants?|candidates?|hiring)\\b[^.]{0,20}\\b(in|within|from)\\b\\s*${P}\\b\\s*(only)\\b|\\b(${PLACES})\\b[ -](only|residents only|based (candidates|applicants) only)\\b|\\bremote[ -]?\\(?\\s*(${PLACES})\\s*(only)?\\s*\\)|\\bremote within ${P}\\b`, 'i');
const INDIA_LOC = /\b(india|indian|bengaluru|bangalore|pune|hyderabad|mumbai|delhi|chennai|gurgaon|gurugram|noida|kolkata)\b/i;
const RELOCATE_OK = /\b(relocat\w+|visa support|visa sponsorship|work permit)\b[^.]{0,60}\b(visa|support|package|provided|sponsor\w*|assist\w*)\b|\bwith visa\b/i;
// "San Francisco, CA, or Remote within United States": the office is open too, so this is not a remote-only job.
const NOT_OFFICE = new RegExp(`\\b(remote|hybrid|on-?site|full|part|time|contract\\w*|permanent|equity|salary|benefits|competitive|only|hours|days|anywhere)\\b|^(${PLACES})$`, 'i');
const namesOffice = (location) => String(location).replace(/\([^)]*\)/g, ' ').split(/[·;|,/]|\s(?:or|and)\s/).map((s) => s.trim())
  .some((s) => /^\p{Lu}[\p{L}.'’ -]{2,}$/u.test(s) && !NOT_OFFICE.test(s));
export function remoteRestrictedRule(text, location = '', workplace = '', person = null) {
  if (worksAbroad(person)) return { drop: false, why: 'can work from another country' };
  const remote = workplace === 'remote' || /\bremote\b/i.test(location);
  if (!remote) return { drop: false, why: 'not a remote job' };
  if (INDIA_LOC.test(location) || /\bIN\b|\bIND\b/.test(location)) return { drop: false, why: 'remote from India' };
  if (OPEN_INDIA_WORDS.test(location)) return { drop: false, why: 'location open to India' };
  const ss = units(clean(text));
  // Anything that opens the door: India office, Asia/worldwide hiring, relocation with a visa.
  const opener = ss.find((s) => INDIA_LOC.test(s) && /\b(office|work from|based|hire|hiring|remote|location)\b/i.test(s))
    || ss.find((s) => OPEN_INDIA_WORDS.test(s) && /\b(remote|hire|hiring|based|located|reside|candidates?|applicants?|contractors?|open to|eligible|work from)\b/i.test(s))
    || ss.find((s) => RELOCATE_OK.test(s) && !NEGATED.test(s));
  if (opener) return { drop: false, why: 'text opens the role to India or relocation', evidence: opener.slice(0, 200) };
  if (!namesOffice(location) && ONLY_PLACE.test(location)) return { drop: true, why: 'location says remote only there', evidence: location };
  for (const s of ss) {
    if (SOFT.test(s) || OPEN_INDIA_WORDS.test(s) || /\b(salary|pay|range|compensation|benefits?|insurance|leave|outside( of)?|time ?zones?|[- ]time|schedule|hours|markets?|experience)\b/i.test(s)) continue;
    if (RESIDE.test(s) || ONLY_PLACE.test(s)) return { drop: true, why: 'must live in another country', evidence: s.slice(0, 300) };
  }
  return { drop: false, why: 'nothing stated' };
}

// (job, person): person is personFacts(profile.yml), or null for the defaults above.
export const RULES = {
  experience: (j, p) => experienceRule(j.text, j.title || '', p ? { ...CANDIDATE, years: p.years } : CANDIDATE),
  sponsorship: (j, p) => sponsorshipRule(j.text, j.region, j.location || '', j.workplace || '', p),
  language: (j, p) => languageRule(j.text, j.title || '', j.lang || null, p),
  joiner: (j, p) => joinerRule(j.text, p),
  part_time: (j) => partTimeRule(j.text, j.title || ''),
  remote_only_abroad: (j, p) => remoteRestrictedRule(j.text, j.location || '', j.workplace || '', p),
};
