// Background process that keeps the visible apply window alive. Started by session.mjs.
//   node src/apply/window.mjs <profile-browser-dir> <cdp-port>
import { chromium } from 'playwright';

const [dir, port] = process.argv.slice(2);
const ctx = await chromium.launchPersistentContext(dir, {
  headless: false,
  viewport: null,
  args: [`--remote-debugging-port=${port}`, '--window-size=1280,900'],
});
ctx.on('close', () => process.exit(0));
if (!ctx.pages().length) await ctx.newPage();
await new Promise(() => {}); // until the window is closed
