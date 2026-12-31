#!/usr/bin/env bash
# The nh-3k-v1 round on a rented GPU, one step at a time, each safe to run again.
#   DATA=/workspace/data RUNS=/workspace/runs ./run_nh3k.sh <step>
# Copy there first: $DATA/fresh.csv (photo_id,species,region,kind of the last fresh-photo test).
# A rented container shows all of its host's cores: set CORES and OMP_NUM_THREADS to the number you rent.
# No login of any kind goes on the machine: backup_r2.py runs elsewhere and reads the photos over SSH.
set -euo pipefail
cd "$(dirname "$0")"
DATA="${DATA:?}" RUNS="${RUNS:?}" OLD=results/nh-2k-v1
CORES="${CORES:-$(nproc)}"
PX=320
HF=https://huggingface.co/radomski-dev/critterboard-northern-hemisphere/resolve/main
SKIP=(results/*/credits.csv.gz "$DATA/fresh.csv")
export DATA PIP_BREAK_SYSTEM_PACKAGES=1  # the machine is ours alone

fine_tune() {  # name, training folder, extra arguments
  local name=$1 data=$2; shift 2
  python train.py --data "$data" --arch vit_small_patch16_224 --init "$RUNS/nh-2k-v1/best.pth" --init-labels $OLD/labels.csv \
    --backgrounds "$DATA/merged/images/train/0" --field-p 0.5 --start-size 256 --size 256 --batch "${BATCH:-64}" --lr "${LR:-1e-4}" \
    --workers "$CORES" --out "$RUNS/$name" "$@" 2>&1 | tee -a "$RUNS/$name.log"
}

case "${1:-}" in
setup)
  apt-get update -qq && apt-get install -y -qq mawk tmux rsync
  pip install -q timm pillow numpy urllib3
  mkdir -p "$DATA/old" "$RUNS/nh-2k-v1"
  [ -s "$DATA/fresh.csv" ]
  curl -fsSL "$HF/model.safetensors" -o "$RUNS/nh-2k-v1/model.safetensors"
  python -c 'import sys, torch; from safetensors.torch import load_file; torch.save(load_file(sys.argv[1]), sys.argv[2])' \
    "$RUNS/nh-2k-v1/model.safetensors" "$RUNS/nh-2k-v1/best.pth"
  cp $OLD/species.csv "$RUNS/nh-2k-v1/"
  grep -v '^0,' $OLD/species.csv > "$DATA/old/species.csv"  # merge_garden.py adds "No animal" itself
  pip freeze > "$RUNS/environment.txt"
  nvidia-smi --query-gpu=name,memory.total --format=csv && nproc && df -h "$DATA"
  ;;
old-test)  # today's model on its own validation photos: which species does it confuse?
  python download.py --data "$DATA/old" --credits $OLD/credits.csv.gz --splits val test --short-side $PX --threads 16 --processes "$CORES"
  python trials.py confused --data "$DATA/old" --run "$RUNS/nh-2k-v1" --out "$DATA" --workers "$CORES"
  ;;
lists)  # 14 GB and 22 GB of lists to read; can run next to old-test and old-train, but select needs more.txt
  # much faster with 36 GB of room: python fetch_dump.py $DATA/../dumps {taxa,observations,photos}.csv.gz, then BUCKET=file://...
  ./stream_garden.sh
  ;;
select)
  python select_garden.py --data "$DATA" --old $OLD/species.csv --europe 1800 --north-america 1000 --more "$DATA/more.txt"
  { gzip -dc $OLD/credits.csv.gz | python -c 'import csv, sys; [print(r["photo_id"]) for r in csv.DictReader(sys.stdin) if r["split"] != "train"]'
    tail -n +2 "$DATA/fresh.csv" | cut -d, -f1; } > "$DATA/want_photos.txt"
  ./stream_commercial_photos.sh
  python select_commercial.py --data "$DATA" --min-photos 150 --per-species 250 --quota 1000 500 --skip "${SKIP[@]}" --more "$DATA/more.txt"
  python select_others.py --data "$DATA" --old $OLD/species.csv --skip "${SKIP[@]}" --aside "$DATA/fresh.csv"
  python place_counts.py --data "$DATA"
  ;;
old-train)
  python download.py --data "$DATA/old" --credits $OLD/credits.csv.gz --short-side $PX --threads 16 --processes "$CORES"
  python download.py --data "$DATA" --list $OLD/backgrounds.csv --out "$DATA/backgrounds" --short-side 512 --threads 16 --processes "$CORES"
  cp $OLD/backgrounds.csv "$DATA/backgrounds/manifest.csv"  # who took them
  ;;
new-photos)
  python download.py --data "$DATA/commercial" --short-side $PX --threads 16 --processes "$CORES"
  ;;
merge)
  python merge_garden.py --old "$DATA/old" --new "$DATA/commercial" --backgrounds "$DATA/backgrounds" --taxa "$DATA/taxa.tsv" --out "$DATA/merged"
  python gbif_photos.py --data "$DATA" --classes "$DATA/merged/species.csv" --photos "$DATA/merged/images" --short-side $PX
  python merge_garden.py --old "$DATA/old" --new "$DATA/commercial" --more "$DATA/arter" --backgrounds "$DATA/backgrounds" --taxa "$DATA/taxa.tsv" --out "$DATA/merged"
  ;;
freeze)  # the test list, before anything is measured
  [ ! -e "$DATA/eval.csv" ] || { echo "eval.csv exists: the test set stays as it is"; exit 1; }
  python app_eval.py list --data "$DATA" --old $OLD/species.csv --fresh "$DATA/fresh.csv" \
    --skip results/commercial-1k-v1/credits.csv.gz results/household-v3/credits.csv.gz
  ;;
eval-photos)
  python download.py --data "$DATA" --list "$DATA/eval.csv" --version large --out "$DATA/eval" --short-side 768 --threads 16 --processes "$CORES"
  ;;
score)  # run name: which place rule, then every rule the apps could use
  run="$RUNS/${2:?run name}"
  python app_eval.py place --data "$DATA" --run "$run" --workers "$CORES"
  python app_eval.py score --data "$DATA" --run "$run" --workers "$CORES"
  rule=$(python -c 'import json, sys; print(json.load(open(sys.argv[1]))["rule"])' "$run/place.json")
  places=(A0); [ "$rule" = A0 ] || places+=("$rule")
  python app_eval.py rules --data "$DATA" --run "$run" --place "${places[@]}" ${CARE:+--care "$CARE"}
  ;;
speed)
  fine_tune speed "$DATA/merged" --epochs 1 --limit-steps "${STEPS:-600}" --teachers
  ;;
trial-photos)
  python trials.py make --data "$DATA/merged" --confused "$DATA/confused.csv" --old $OLD/species.csv --out "$DATA/trial" --workers "$CORES"
  ;;
trial)  # name, 224 or 320, extra arguments: t0 224 | t1 320 | t2 224 --label-smoothing 0 | t3 224 --teachers | t4 what helped
  name=$2 size=$3; shift 3
  fine_tune "$name" "$DATA/trial/$size" --epochs 2 "$@"
  ;;
trial-scores)
  shift
  python trials.py score --data "$DATA/trial/320" --unknown "$DATA/commercial" --old $OLD/species.csv \
    --run "${@/#/$RUNS/}" --out "$RUNS/trials.json" --workers "$CORES"
  ;;
train)  # extra arguments: what the trials chose
  shift
  fine_tune nh-3k-v1 "$DATA/merged" --teachers --epochs 12 "$@"  # what the trials chose
  ;;
*) sed -n 's/^\([a-z-]*\))\(.*\)$/\1 \2/p' "$0"; exit 1 ;;
esac
