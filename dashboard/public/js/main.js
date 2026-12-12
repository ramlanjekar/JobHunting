/* Hunt Ledger: dashboard page. Data comes from /api/bootstrap; the server pushes changes over /api/events. */
// Entry point. Page modules register themselves in VIEWS and events.js attaches the handlers when imported.
import { esc } from './core.js';
import { connectEvents, load } from './store.js';
import './derive.js';
import './render.js';
import './overview.js';
import './jobs.js';
import './dialogs.js';
import './queue.js';
import './apps.js';
import './filters.js';
import './scan.js';
import './profile.js';
import './activity.js';
import { renderChat } from './chat.js';
import './events.js';

load().then(() => { connectEvents(); renderChat(); }).catch((e) => { document.body.insertAdjacentHTML('afterbegin', `<div class="toast err" style="opacity:1">Could not load the dashboard: ${esc(e.message)}</div>`); });
