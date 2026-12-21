"""Run locally on the HM host as root. Only aggregate counts leave this process."""
import json
import subprocess
import sys

def read(user, db, sql):
    command = ['runuser','-u',user,'--','psql','-XqAt','-v','ON_ERROR_STOP=1',
               '-h','/var/run/postgresql','-d',db,'-c',
               "BEGIN READ ONLY; SET LOCAL statement_timeout='12s'; "+sql+"; COMMIT"]
    result = subprocess.run(command, capture_output=True, check=True, timeout=18)
    return [json.loads(line) for line in result.stdout.splitlines()]

def latest():
    rows = read('postgres','wip_hm',"""
      SELECT DISTINCT ON (account_id) json_build_array(account_id::text, revision, payload)
      FROM cloud_v1.saves ORDER BY account_id, revision DESC""")
    return {key:(rev,data) for key,rev,data in rows}

def compare(before, live, after):
    fields = 'xp coins wins items loadout resources faction name'.split()
    mismatches = dict.fromkeys(fields,0)
    seen = set()
    duplicates = missing_index = extra = changed = invalid = 0
    stable = {k for k in before if before[k]==after.get(k)}
    for key,data,indexed in live:
        if key in seen:
            duplicates += 1
            continue
        seen.add(key)
        missing_index += int(not indexed)
        if key not in stable:
            extra += int(key not in before and key not in after)
            continue
        expected = before[key][1]
        if not isinstance(expected,dict) or not isinstance(data,dict):
            invalid += 1
            continue
        changed += int(data != expected)
        for field in fields:
            mismatches[field] += int(expected.get(field)!=data.get(field) or
                                     (field in expected)!=(field in data))
    return dict(saves=len(after),view=len(seen),duplicates=duplicates,
                concurrent=len((before.keys()|after.keys())-stable),
                missing=len(stable-seen),extra=extra,unindexed=missing_index,
                invalid=invalid,different=changed,fields=mismatches)

def main():
    before = latest()
    live = read('hm_analytics_app','hm_qa_test',"""
      SELECT json_build_array(h.account_id::text,COALESCE(h.campaign,h.profile),
                              a.character_id IS NOT NULL)
      FROM hm_live_read.characters h LEFT JOIN hm_analytics.characters a
      ON a.account_id=h.account_id::text""")
    report = compare(before,live,latest())
    print(json.dumps(report))
    return int(not report['saves'] or any(report[k] for k in report
               if k not in ('saves','view','fields')))

if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception:
        sys.exit('Сверка недоступна. Проверьте роли, базы и представления ХМ.')
