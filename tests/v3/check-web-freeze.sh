#!/bin/sh
cd "$(dirname "$0")/../.." || exit 1
d=${TODO_WEB_FREEZE_LOG_DIR:?set an absolute fresh log directory}
case "$d" in /*) ;; *) exit 2 ;; esac
export TODO_WEB_FREEZE_LOG_DIR
mkdir -p "$d" || exit 1
run(){ name=$1; shift; echo "START $name $(date +%T)" >> "$d/status.log"; "$@" > "$d/$name.log" 2>&1; rc=$?; echo "$rc" > "$d/$name.exit"; echo "EXIT $name $rc $(date +%T)" >> "$d/status.log"; }
case "$1" in
core)
 run typecheck npm run typecheck
 run contracts npm run check:contracts
 run parity node scripts/check-v3-ui-parity.mjs
 run unit npm test
 run local node --import=tsx --test tests/v3/local.test.mjs
 run series-epoch3 node --import=tsx --test tests/v3/series-epoch3.test.mjs
 run scale node --import=tsx --test tests/v3/scale.test.mjs
 run date node --import=tsx --test tests/v3/task-date-label.test.mjs
 run r7-local node --expose-gc --import=tsx --test tests/v3/feature-recovery-r7.test.mjs tests/v3/backup-r704.test.mjs tests/v3/backup-gates.test.mjs tests/v3/backup-capacity.test.mjs tests/v3/backup-restore.test.mjs tests/v3/conflict-resolution-r704.test.mjs tests/v3/conflict-decision-r704.test.mjs tests/v3/isolated-overwrite-r705.test.mjs tests/v3/isolated-merge-r705.test.mjs tests/v3/backup-encryption.test.mjs tests/v3/complex-conflict-review.test.mjs tests/v3/disaster-recovery.test.mjs
 run build npm run build
 ;;
 browser1|browser2|browser3)
 idx=0
 while IFS= read -r f; do
 idx=$((idx+1)); group=$(((idx-1)%3+1))
 if [ "browser$group" = "$1" ]; then run "$(basename "$f" .test.mjs)" node --test "$f"; fi
 done < tests/v3/web-freeze-browser.txt
 ;;
 r7-browser)
 run r7-browser node --test tests/v3/backup-gates-browser.test.mjs tests/v3/backup-restore-browser.test.mjs tests/v3/conflict-decision-browser.test.mjs tests/v3/isolated-overwrite-browser.test.mjs tests/v3/isolated-merge-browser.test.mjs
 ;;
 all)
 # Do not let a previous run's exit files mask a missing group.
 if [ -n "$(ls -A "$d")" ]; then echo 'freeze log directory must be empty' >&2; exit 2; fi
 : > "$d/status.log"
 for group in core browser1 browser2 browser3 r7-browser; do sh "$0" "$group" & done
 wait
 run diff git diff --check
 run css npm run check:ui-css
 python3 - <<'PY'
from pathlib import Path
import re,sys,os
d=Path(os.environ["TODO_WEB_FREEZE_LOG_DIR"])
names=['typecheck','contracts','parity','unit','local','scale','date','r7-local','build','r7-browser','series-epoch3','diff','css']+[Path(x).name.removesuffix('.test.mjs') for x in Path('tests/v3/web-freeze-browser.txt').read_text().splitlines()]
# Every V3 test file is explicitly accounted for, except the separately
# authorized PostgreSQL integration suite. No native or release commands.
from collections import Counter
commands='\n'.join(line for line in Path('tests/v3/check-web-freeze.sh').read_text().splitlines() if line.startswith(' run '))
files=re.findall(r'tests/v3/[\w-]+\.test\.mjs',commands)+Path('tests/v3/web-freeze-browser.txt').read_text().splitlines()
actual={str(p) for p in Path('tests/v3').glob('*.test.mjs')}-{ 'tests/v3/pg-integration.test.mjs' }
if set(files)!=actual or any(n!=1 for n in Counter(files).values()):
 print('MANIFEST MISMATCH', sorted(actual-set(files)), sorted(set(files)-actual), Counter(files))
 sys.exit(2)
bad=[];total=0
static={'typecheck','contracts','parity','build','diff','css'}
for n in names:
 p=d/(n+'.exit');rc=p.read_text().strip() if p.exists() else 'missing'
 if rc!='0':bad.append((n,rc))
 log=d/(n+'.log')
 s=log.read_text(errors='replace') if log.exists() else ''
 passed=re.findall(r'(?m)^[ℹ#] pass\s+(\d+)',s)
 if n not in static:
  counts={key:re.findall(r'(?m)^[ℹ#] '+key+r'\s+(\d+)',s) for key in ('tests','pass','fail','cancelled','skipped','todo')}
  if not all(counts.values()) or int(counts['tests'][-1])!=int(counts['pass'][-1]) or any(int(counts[k][-1]) for k in ('fail','cancelled','skipped','todo')):
   bad.append((n,'incomplete/unsuccessful test summary'))
 if passed:total+=int(passed[-1])
 print(n,rc,'pass='+passed[-1] if passed else '')
print('TOTAL',total,'BAD',bad)
sys.exit(bool(bad))
PY
 rc=$?; echo "$rc" > "$d/final.exit"; exit "$rc"
 ;;
esac
