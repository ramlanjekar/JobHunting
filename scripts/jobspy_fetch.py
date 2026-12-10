#!/usr/bin/env python3
"""Bridge between `npm run scan` and JobSpy (https://github.com/speedyapply/JobSpy, MIT).

Reads one JSON object on stdin:
    {"defaults": {...scrape_jobs kwargs...},
     "site_options": {"seek": {"country_indeed": "australia"}, ...},
     "searches": [{"search_term": "...", "location": "...", ...}, ...],
     "delay_seconds": 8, "site_timeout": 60}
Any scrape_jobs() argument may appear in defaults, a search or site_options (later wins:
defaults < search < site_options, so a regional board keeps its own country/location). Unknown names are reported, not passed.

Searches run one after another (gentle on LinkedIn). Within a search each site runs in its
own thread with its own deadline, so one hung board can't stall the rest.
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
from concurrent.futures import ThreadPoolExecutor, wait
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
    delay = float(req.get("delay_seconds") or 0)
    timeout = float(req.get("site_timeout") or 60)
    with_desc = bool(req.get("keep_description"))
    caps = req.get("site_caps") or {}
    jobs, errors, sites_seen, timing = [], [], {}, {}
    if unknown:
        errors.append(f"ignored unknown scrape_jobs options: {', '.join(sorted(unknown))}")

    pool = ThreadPoolExecutor(max_workers=16)
    for i, s in enumerate(searches):
        sites = s.get("site_name") or default_sites
        base = {**defaults, **pick(s, unknown)}
        label = f"{base.get('search_term') or base.get('google_search_term')} @ {base.get('location') or 'any'}"
        if base.get("is_remote"):
            label += " (remote)"
        print(f"[jobspy] {i + 1}/{len(searches)} {label}: {', '.join(sites)}", file=sys.stderr)

        futures = {}
        for site in sites:
            kwargs = {**defaults, **pick(s, set()), **site_opts.get(site, {}), "site_name": [site], "verbose": 0}
            if site in caps and (kwargs.get("results_wanted") or 15) > caps[site]:
                kwargs["results_wanted"] = caps[site]
            futures[pool.submit(timed_scrape, **kwargs)] = (site, kwargs)
        done, pending = wait(futures, timeout=timeout)
        counts = []
        for f in pending:
            site, _ = futures[f]
            errors.append(f"{site} ({label}): no answer within {timeout:.0f}s")
            if not isinstance(sites_seen.get(site), int):
                sites_seen[site] = "timeout"
            counts.append(f"{site} timeout")
        for f in done:
            site, kwargs = futures[f]
            try:
                df, ms = f.result()
                t = timing.setdefault(site, {"units": 0, "ms": 0})
                t["units"] += 1
                t["ms"] += round(ms)
            except Exception as e:  # bad argument or a scraper crash: report and move on
                errors.append(f"{site} ({label}): {type(e).__name__}: {str(e)[:200]}")
                if not isinstance(sites_seen.get(site), int):
                    sites_seen[site] = "error"
                counts.append(f"{site} error")
                continue
            for err in (getattr(df, "attrs", {}).get("errors") or {}).values():
                errors.append(f"{site} ({label}): {str(err)[:200]}")
            cols = [c for c in KEEP if c in df.columns and (with_desc or c != "description")]
            for rec in df[cols].to_dict(orient="records"):
                row = {k: clean(v) for k, v in rec.items()}
                row["search"] = label
                row["search_location"] = kwargs.get("location")
                row["search_remote"] = bool(kwargs.get("is_remote"))
                jobs.append(row)
            prev = sites_seen.get(site)
            sites_seen[site] = (prev if isinstance(prev, int) else 0) + len(df)
            counts.append(f"{site} {len(df)}")
        print(f"[jobspy]   {', '.join(sorted(counts))}", file=sys.stderr)
        if delay and i < len(searches) - 1:
            time.sleep(delay)

    json.dump({"jobs": jobs, "errors": errors, "sites": sites_seen, "timing": timing}, sys.stdout)
    sys.stdout.flush()
    os._exit(0)  # don't wait for threads still stuck on a hung board


if __name__ == "__main__":
    main()
