#!/bin/sh
cd "$(dirname "$0")/../.." || exit 1
case "$#:$1:${2-}" in
 1:all:|1:serial:|1:core:|1:browser[123]:|1:r7-browser:|2:core:serial|2:browser[123]:serial|2:r7-browser:serial) ;;
 *) echo 'usage: check-web-freeze.sh all|serial|core|browser1|browser2|browser3|r7-browser' >&2; exit 2 ;;
esac
d=${TODO_WEB_FREEZE_LOG_DIR:?set an absolute fresh log directory}
case "$d" in /*) ;; *) exit 2 ;; esac
export TODO_WEB_FREEZE_LOG_DIR
mkdir -p "$d" || exit 1
runner=tests/v3/check-web-freeze.sh
failed=0
workers=
if [ "$2" = serial ]; then
 workers=--test-concurrency=1
 export TODO_WEB_FREEZE_SERIAL=1
fi
run(){
 name=$1; shift
 echo "START $name $(date +%T)" >> "$d/status.log"
 "$@" > "$d/$name.log" 2>&1
 rc=$?
 if [ "$rc" != 0 ]; then failed=1; fi
 echo "$rc" > "$d/$name.exit"
 echo "EXIT $name $rc $(date +%T)" >> "$d/status.log"
}
validate(){
 python3 - "$1" <<'PY'
from collections import Counter
from pathlib import Path
import re,sys,os
d=Path(os.environ["TODO_WEB_FREEZE_LOG_DIR"])
manifest=Path('tests/v3/web-freeze-browser.txt').read_bytes().decode('utf-8').replace('\r\n','\n')
browser=manifest.removesuffix('\n').split('\n')
if not browser or any(not re.fullmatch(r'tests/v3/[\w-]+\.test\.mjs',f) for f in browser):
 print('INVALID BROWSER MANIFEST')
 sys.exit(2)
# Check every V3 file exactly once, excluding PostgreSQL. Validate before
# executing any stage, then recheck before accepting the final report.
commands=[line for line in Path('tests/v3/check-web-freeze.sh').read_text().splitlines() if line.startswith(' run ')]
files=re.findall(r'tests/v3/[\w-]+\.test\.mjs','\n'.join(commands))+browser
actual={str(p) for p in Path('tests/v3').glob('*.test.mjs')}-{'tests/v3/pg-integration.test.mjs'}
names=['typecheck','contracts','parity','unit','local','scale','date','r7-local','build','r7-browser','series-epoch3','diff','css']
if Counter(line.split()[1] for line in commands)!=Counter(names):
 print('STAGE MISMATCH')
 sys.exit(2)
names.extend(Path(f).name.removesuffix('.test.mjs') for f in browser)
if Counter(files)!=Counter(actual) or len(set(names))!=len(names) or set(names)&{'final','status'}:
 print('MANIFEST MISMATCH', sorted(actual-set(files)), sorted(set(files)-actual), [k for k,v in Counter(files).items() if v>1])
 sys.exit(2)
if sys.argv[1]=='preflight':sys.exit(0)
bad=[];total=0
static={'typecheck','contracts','parity','build','diff','css'}
for n in names:
 p=d/(n+'.exit');rc=p.read_text().strip() if p.exists() else 'missing'
 if rc!='0':bad.append((n,rc))
 log=d/(n+'.log')
 s=log.read_text(errors='replace') if log.exists() else ''
 passed=''
 if n not in static:
  counts={key:re.findall(r'(?m)^[ℹ#] '+key+r'[ \t]+(\d+)[ \t]*$',s) for key in ('tests','pass','fail','cancelled','skipped','todo')}
  if any(len(values)!=1 for values in counts.values()):
   bad.append((n,'missing or duplicate summary'))
  else:
   result={k:int(v[0]) for k,v in counts.items()}
   if result['tests']==0 or result['tests']!=result['pass'] or any(result[k] for k in ('fail','cancelled','skipped','todo')):
    bad.append((n,'empty or unsuccessful test summary'))
   passed='pass='+str(result['pass'])
   total+=result['pass']
 print(n,rc,passed)
print('TOTAL',total,'BAD',bad)
sys.exit(bool(bad))
PY
}
validate preflight || exit 2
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
 run r7-local node --expose-gc --import=tsx --test $workers tests/v3/feature-recovery-r7.test.mjs tests/v3/backup-r704.test.mjs tests/v3/backup-gates.test.mjs tests/v3/backup-capacity.test.mjs tests/v3/backup-restore.test.mjs tests/v3/conflict-resolution-r704.test.mjs tests/v3/conflict-decision-r704.test.mjs tests/v3/isolated-overwrite-r705.test.mjs tests/v3/isolated-merge-r705.test.mjs tests/v3/backup-encryption.test.mjs tests/v3/complex-conflict-review.test.mjs tests/v3/disaster-recovery.test.mjs
 run build npm run build
 ;;
 browser1|browser2|browser3)
 idx=0
 cr=$(printf '\r')
 while IFS= read -r f || [ -n "$f" ]; do
 f=${f%"$cr"}
 idx=$((idx+1)); group=$(((idx-1)%3+1))
 if [ "browser$group" = "$1" ]; then run "$(basename "$f" .test.mjs)" node --test "$f"; fi
 done < tests/v3/web-freeze-browser.txt
 ;;
 r7-browser)
 run r7-browser node --test $workers tests/v3/backup-gates-browser.test.mjs tests/v3/backup-restore-browser.test.mjs tests/v3/conflict-decision-browser.test.mjs tests/v3/isolated-overwrite-browser.test.mjs tests/v3/isolated-merge-browser.test.mjs
 ;;
 all|serial)
 # No exit file from a prior run can mask a missing group.
 if [ -n "$(ls -A "$d")" ]; then echo 'freeze log directory must be empty' >&2; exit 2; fi
 : > "$d/status.log"
 for group in core browser1 browser2 browser3 r7-browser; do
  if [ "$1" = serial ]; then
   sh "$runner" "$group" serial
  else
   sh "$runner" "$group" &
  fi
 done
 wait
 run diff git diff --check
 run css npm run check:ui-css
 validate report
 rc=$?; echo "$rc" > "$d/final.exit"; exit "$rc"
 ;;
esac
exit "$failed"
