"""Read the AIHawk jobs dataset (Hugging Face feder-cr/jobs, parquet files) for src/boards/aihawk.mjs.

Node downloads the files; this script only reads them with duckdb (requirements.txt).

  slim <raw.parquet> <out.parquet> <since ISO>
      Keep rows posted (by AIHawk's date) since <since> that are in India, or remote abroad and not
      US-only. Writes the kept rows (with description) to <out.parquet>.
  rows <dir>
      Every kept row of the slim files in <dir> as JSON lines, without the description.
  describe <dir>
      Reads URLs (one per line) on stdin, prints {url, description} JSON lines for them.

AIHawk's posted_at is often the day it first saw a job, so it is never earlier than the real posting
date: a window on it keeps every job really posted in that window (plus older ones, which the real-date
check drops later).
"""
import glob
import json
import os
import sys

import duckdb

REMOTE_LOC = r"\b(remote|work from home|wfh|anywhere)\b"
REMOTE_DESC = r"\b(fully remote|100% remote|remote-first|remote first|work from anywhere|remote position|this is a remote|remote role)\b"
OPEN_TO_INDIA = r"\b(india|apac|asia|asia[ -]pacific|worldwide|anywhere in the world|global(ly)? remote|work from anywhere|any country|all countries)\b"
US_ONLY = r"(United States|USA|\bUS\b|, [A-Z]{2}\b|\bU\.S\.)"


def q(s):
    return "'" + str(s).replace("'", "''") + "'"


def slim(raw, out, since):
    con = duckdb.connect()
    con.execute(
        f"""
        copy (
          select url, title, company, location, country, posted_at, description,
                 country <> 'IN' or country is null as abroad
          from (
            select *,
              regexp_matches(lower(coalesce(location,'') || ' ' || coalesce(title,'')), '{REMOTE_LOC}') or
              regexp_matches(lower(coalesce(description,'')), '{REMOTE_DESC}') as remote,
              regexp_matches(lower(coalesce(location,'') || ' ' || coalesce(description,'')), '{OPEN_TO_INDIA}') as open_india,
              coalesce(country,'') = 'US' or regexp_matches(coalesce(location,''), '{US_ONLY}') as us
            from read_parquet({q(raw)})
            where posted_at >= {q(since)}::timestamp and url like 'http%'
          )
          where country = 'IN' or (remote and (open_india or not us))
        ) to {q(out)} (format parquet, compression zstd)
        """
    )
    n = con.execute(f"select count(*) from read_parquet({q(out)})").fetchone()[0]
    print(json.dumps({"kept": n}))


def _files(d):
    files = sorted(glob.glob(os.path.join(d, "slim_*.parquet")))
    if not files:
        sys.exit(0)
    return files


def rows(d):
    con = duckdb.connect()
    cur = con.execute(
        "select url, title, company, location, country, posted_at::varchar, abroad, length(coalesce(description,'')) "
        "from read_parquet(?) qualify row_number() over (partition by url order by posted_at desc) = 1",
        [_files(d)],
    )
    keys = ["url", "title", "company", "location", "country", "posted", "abroad", "dlen"]
    while True:
        batch = cur.fetchmany(5000)
        if not batch:
            break
        for r in batch:
            sys.stdout.write(json.dumps(dict(zip(keys, r))) + "\n")


def describe(d):
    urls = [u.strip() for u in sys.stdin if u.strip()]
    if not urls:
        return
    con = duckdb.connect()
    con.execute("create table want(url varchar)")
    con.executemany("insert into want values (?)", [[u] for u in urls])
    cur = con.execute(
        "select f.url, any_value(f.description) from read_parquet(?) f join want using (url) group by 1",
        [_files(d)],
    )
    for url, desc in cur.fetchall():
        sys.stdout.write(json.dumps({"url": url, "description": desc or ""}) + "\n")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "slim":
        slim(*sys.argv[2:5])
    elif cmd == "rows":
        rows(sys.argv[2])
    elif cmd == "describe":
        describe(sys.argv[2])
    else:
        sys.exit(__doc__)
