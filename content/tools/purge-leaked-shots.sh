#!/usr/bin/env bash
# يستبدل في سجلّ git كله لقطات الـ commit d54112e غير المطموسة بنسخها المطموسة من 37a4f7c.
# الشجرة النهائية لا تتغيّر؛ تتغيّر هويات الـ commits التي تلي d54112e فقط.
# الاستخدام (على جهازك، لا داخل نسخة عمل قديمة):
#   bash purge-leaked-shots.sh
set -euo pipefail
BR=claude/upbeat-ramanujan-weryd0
WORK=$(mktemp -d)
cd "$WORK"
git clone --single-branch -b "$BR" https://github.com/MagdyAqel/SMART-Ai.git repo
cd repo
OLD_HEAD=$(git rev-parse HEAD)
mkdir -p "$WORK/blobs"
git diff-tree --no-commit-id -r --name-only d54112e \
  | grep -E 'image-prompts__0[2-9]|chatgpt-teacher__(0[2-9]|1[0-4])' \
  | while read -r p; do
      o=$(git rev-parse "d54112e:$p"); n=$(git rev-parse "37a4f7c:$p")
      [ "$o" != "$n" ] && git cat-file blob "$n" > "$WORK/blobs/$o"
    done
echo "لقطات ستُستبدل: $(ls "$WORK/blobs" | wc -l)"   # المتوقع 16
python3 -m pip install --user -q git-filter-repo
BLOBDIR="$WORK/blobs" python3 -m git_filter_repo --force --blob-callback '
import os
f = os.path.join(os.environ["BLOBDIR"], blob.original_id.decode())
if os.path.exists(f):
    blob.data = open(f, "rb").read()
'
for o in $(ls "$WORK/blobs"); do
  [ -z "$(git log --all --format=%h --find-object="$o")" ] || { echo "ما زالت لقطة في السجلّ: $o"; exit 1; }
done
git remote add origin https://github.com/MagdyAqel/SMART-Ai.git
git fetch -q origin "$BR"
[ "$(git rev-parse "FETCH_HEAD^{tree}")" = "$(git rev-parse "HEAD^{tree}")" ] || { echo "الشجرة النهائية اختلفت؛ توقف."; exit 1; }
git push --force-with-lease="$BR:$OLD_HEAD" origin "HEAD:$BR"
echo "تم. السجلّ الجديد: $(git rev-parse HEAD)"
