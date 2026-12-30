#!/usr/bin/env bash
# Commercial-use variant of step 3: every observation in eu_obs.tsv (not just the sampled 400),
# keeping only first photos whose licence allows commercial use. NonCommercial photos are dropped;
# ND/SA are kept in the output and filtered by select_commercial.py (see README for why).
# Output (in $DATA/commercial/): cand.tsv = photo_id, ext, license, obs_uuid, observer_id, taxon_id, quality_grade
# With $DATA/want_photos.txt (photo ids of earlier tests), also photo_obs.tsv = photo_id, obs_uuid, so that
# place_counts.py can look up where and when they were taken.
set -euo pipefail
DATA="${DATA:?set DATA to a working directory}"
BUCKET="${BUCKET:-https://inaturalist-open-data.s3.amazonaws.com}"
cd "$DATA"
mkdir -p commercial
[ -f want_photos.txt ] || : > want_photos.txt
: > commercial/photo_obs.tsv
cut -f1,3,4 eu_obs.tsv > commercial/obs_all.tsv
curl -fsS --retry 5 "$BUCKET/photos.csv.gz" | gzip -dc | \
mawk -F'\t' -v OFS='\t' '
  FILENAME=="commercial/obs_all.tsv" { tax[$1]=$2; grade[$1]=$3; next }
  FILENAME=="want_photos.txt" { want[$1]=1; next }
  ($2 in want) { print $2, $3 > "commercial/photo_obs.tsv" }
  $9=="0" && ($3 in tax) && $6 !~ /NC/ { print $2, $5, $6, $3, $4, tax[$3], grade[$3] }' \
  commercial/obs_all.tsv want_photos.txt - > commercial/cand.tsv
wc -l commercial/obs_all.tsv commercial/cand.tsv commercial/photo_obs.tsv
