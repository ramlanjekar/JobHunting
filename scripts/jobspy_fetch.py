#!/usr/bin/env python3
"""Bridge between `npm run scan` and JobSpy (https://github.com/speedyapply/JobSpy, MIT).

Reads one JSON object on stdin:
    {"defaults": {...scrape_jobs kwargs...},
     "site_options": {"seek": {"country_indeed": "australia"}, ...},
     "searches": [{"search_term": "...", "location": "...", ...}, ...],
     "site_pace": {"linkedin": {"delay_seconds": 20}, "naukri": {"at_once": 2}}, "site_timeout": 60}
Any scrape_jobs() argument may appear in defaults, a search or site_options (later wins:
defaults < search < site_options, so a regional board keeps its own country/location). Unknown names are reported, not passed.

Every site works through its own searches at its own pace (site_pace: at_once searches side by side, delay_seconds
between two), so a slow or careful site never holds up the others. A search that hangs is given up after site_timeout.
Prints one JSON object on stdout: {"jobs": [...], "errors": [...], "sites": {site: count|error},
"timing": {site: {"units": searches answered, "ms": total time}}}
Progress goes to stderr. Public job pages only: no logins, no cookies, no CAPTCHA handling.
"""
import inspect
import json
import math
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor, TimeoutError as TooSlow
from threading import Lock, Thread
from datetime import date, datetime

try:
    from jobspy import scrape_jobs
except ImportError:
    print(json.dumps({"jobs": [], "fatal": "python-jobspy is not installed in this Python. Run `npm run setup:python`."}))
    sys.exit(0)

ALLOWED = set(inspect.signature(scrape_jobs).parameters) - {"verbose", "site_name"}
KEEP = [
    "site", "job_url", "job_url_direct", "title", "company", "location", "date_posted",
    "interval", "min_amount", "max_amount", "currency", "is_remote", "job_type",
    "work_from_home_type", "salary_source", "description",
]


def clean(v):
    if v is None:
        return None
    if isinstance(v, float) and math.isnan(v):
        return None
    if isinstance(v, (date, datetime)):
        return v.isoformat()
    if hasattr(v, "item"):  # numpy scalar
        return clean(v.item())
    return v


def timed_scrape(**kwargs):
    t0 = time.time()
    df = scrape_jobs(**kwargs)
    return df, (time.time() - t0) * 1000


def pick(d, unknown):
    out = {}
    for k, v in (d or {}).items():
        if k in ALLOWED:
            out[k] = v
        elif k != "site_name":
            unknown.add(k)
    return out


def main():
    req = json.load(sys.stdin)
    unknown = set()
    defaults = pick(req.get("defaults"), unknown)
    default_sites = (req.get("defaults") or {}).get("site_name") or ["linkedin", "indeed", "naukri"]
    site_opts = {s: pick(o, unknown) for s, o in (req.get("site_options") or {}).items()}
    searches = req.get("searches") or []
    pace = req.get("site_pace") or {}
    timeout = float(req.get("site_timeout") or 60)
    with_desc = bool(req.get("keep_description"))
    caps = req.get("site_caps") or {}
    found, errors, sites_seen, timing = [], [], {}, {}
    if unknown:
        errors.append(f"ignored unknown scrape_jobs options: {', '.join(sorted(unknown))}")

    todo = {}  # site -> its searches, in the order the person listed them
    for i, s in enumerate(searches):
        for site in s.get("site_name") or default_sites:
            todo.setdefault(site, []).append((i, s))
    lock = Lock()

    def note(site, state, message):
        errors.append(message)
        if not isinstance(sites_seen.get(site), int):
            sites_seen[site] = state

    def one(site, i, s):
        kwargs = {**defaults, **pick(s, set()), **site_opts.get(site, {}), "site_name": [site], "verbose": 0}
        if site in caps and (kwargs.get("results_wanted") or 15) > caps[site]:
            kwargs["results_wanted"] = caps[site]
        base = {**defaults, **pick(s, unknown)}
        label = f"{base.get('search_term') or base.get('google_search_term')} @ {base.get('location') or 'any'}"
        if base.get("is_remote"):
            label += " (remote)"
        # A thread of its own per search: one that hangs is left behind and its site goes on.
        pool = ThreadPoolExecutor(max_workers=1)
        try:
            df, ms = pool.submit(timed_scrape, **kwargs).result(timeout=timeout)
            cols = [c for c in KEEP if c in df.columns and (with_desc or c != "description")]
            rows = [{k: clean(v) for k, v in rec.items()} for rec in df[cols].to_dict(orient="records")]
        except TooSlow:
            with lock:
                note(site, "timeout", f"{site} ({label}): no answer within {timeout:.0f}s")
            return
        except Exception as e:  # bad argument or a scraper crash: report and move on
            with lock:
                note(site, "error", f"{site} ({label}): {type(e).__name__}: {str(e)[:200]}")
            return
        finally:
            pool.shutdown(wait=False)
        for row in rows:
            row.update(search=label, search_location=kwargs.get("location"), search_remote=bool(kwargs.get("is_remote")))
        with lock:
            for err in (getattr(df, "attrs", {}).get("errors") or {}).values():
                errors.append(f"{site} ({label}): {str(err)[:200]}")
            t = timing.setdefault(site, {"units": 0, "ms": 0})
            t["units"] += 1
            t["ms"] += round(ms)
            prev = sites_seen.get(site)
            sites_seen[site] = (prev if isinstance(prev, int) else 0) + len(rows)
            found.append((i, site, rows))
            print(f"[jobspy] {site}: {label}: {len(rows)}", file=sys.stderr, flush=True)

    def worker(site, queue):
        delay = float((pace.get(site) or {}).get("delay_seconds") or 0)
        while True:
            with lock:
                if not queue:
                    return
                i, s = queue.pop(0)
                more = bool(queue)
            one(site, i, s)
            if delay and more:
                time.sleep(delay)

    threads = [Thread(target=worker, args=(site, queue), daemon=True)
               for site, queue in todo.items()
               for _ in range(max(1, int((pace.get(site) or {}).get("at_once") or 1)))]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    # In the order of the searches, whichever site was faster: the first copy of a job is the one the scan keeps.
    jobs = [row for _, _, rows in sorted(found, key=lambda x: (x[0], x[1])) for row in rows]

    json.dump({"jobs": jobs, "errors": errors, "sites": sites_seen, "timing": timing}, sys.stdout)
    sys.stdout.flush()
    os._exit(0)  # don't wait for threads still stuck on a hung board


if __name__ == "__main__":
    main()
