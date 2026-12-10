// Hacker News "Who is hiring?" comments. Not a form: a comment names an email address or links to the
// company's careers page or a hiring-system posting. toForm follows a single hiring-system link (the generic
// steps then take over on that site) and otherwise reports the contacts, so the user can send an email
// that Claude drafts. Draft.
const ATS = /greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|myworkdayjobs\.com|recruitee\.com|breezy\.hr|teamtailor\.com|bamboohr\.com|applytojob\.com|wellfound\.com|ycombinator\.com\/companies/i;

export default {
  async toForm(page) {
    if (new URL(page.url()).hostname !== 'news.ycombinator.com') return { state: 'continue' };
    const c = await page.evaluate(() => {
      const id = new URL(location.href).searchParams.get('id');
      const box = (id && document.getElementById(id)?.querySelector('.commtext')) || document.querySelector('.commtext');
      const text = (box?.innerText || '').slice(0, 3000);
      const links = [...(box?.querySelectorAll('a[href]') || [])].map((a) => a.href).filter((h) => /^https?:/.test(h) && !h.includes('news.ycombinator.com'));
      const emails = [...new Set((text.replace(/\s*\[\s*at\s*\]\s*|\s+at\s+(?=[\w-]+\s*(\.|dot))/gi, '@').replace(/\s*\[\s*dot\s*\]\s*|\s+dot\s+/gi, '.').match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) || []))];
      return { text, links, emails };
    });
    const ats = [...new Set(c.links.filter((l) => ATS.test(l)))];
    if (ats.length === 1) {
      await page.goto(ats[0], { waitUntil: 'domcontentloaded', timeout: 45000 });
      return { state: 'continue', note: `followed the posting's link to ${new URL(ats[0]).hostname}` };
    }
    return { state: 'contact', note: 'Hacker News post: no form. Email or follow a link.', emails: c.emails, links: c.links.slice(0, 8), text: c.text.slice(0, 1200) };
  },
};
