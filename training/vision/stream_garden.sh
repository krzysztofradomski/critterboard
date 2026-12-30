#!/usr/bin/env bash
# Observations for a Northern Hemisphere model (see select_garden.py), streamed from the
# iNaturalist AWS Open Data dumps. Insects, arachnids, slugs and snails, research grade and
# needs ID, in Europe (E) and North America (N); garden_groups.txt taxa also elsewhere (O).
#   DATA=/path/to/vdata ./stream_garden.sh          # about 14 GB to read, 6 GB to keep
# garden_obs.tsv: obs_uuid, observer_id, taxon_id, quality_grade, region, lat, lon, month (or empty)
set -euo pipefail
DATA="${DATA:?set DATA to a working directory}"
HERE="$(cd "$(dirname "$0")" && pwd)"
BUCKET="${BUCKET:-https://inaturalist-open-data.s3.amazonaws.com}"
mkdir -p "$DATA" && cd "$DATA"

[ -s taxa.tsv ] || { curl -fsS "$BUCKET/taxa.csv.gz" | gzip -dc > taxa.tsv.part && mv taxa.tsv.part taxa.tsv; }

# taxon_id -> the taxon it counts as, and whether it is in a group. Species count as themselves,
# infraspecific taxa as their species, coarser taxa only when they are (in) a group.
grep -v '^#' "$HERE/garden_groups.txt" | cut -d, -f1 | grep . | \
mawk -F'\t' -v OFS='\t' '
  FNR==1 { file++ }
  file==1 { want[$0]=1; next }
  file==2 { if (($5 in want) && $6=="true" && ($4=="order" || $4=="family" || $4=="genus") && $2 ~ /\/(47158|47119)(\/|$)/) group[$1]=1; next }
  $6=="true" && $2 ~ /\/(47158|47119|47114)(\/|$)/ {
    n=split($2,a,"/"); g=($1 in group)
    for (i=1; i<=n; i++) if (a[i] in group) g=1
    if ($4=="species") print $1, $1, g
    else if ($4=="subspecies" || $4=="variety" || $4=="form" || $4=="infrahybrid") print $1, a[n], g
    else if (g) print $1, $1, g
  }' - taxa.tsv taxa.tsv > taxon_map.tsv

# Europe box as in stream_obs.sh (minus Anatolia / Cyprus / Levant); North America box from
# Mexico to Alaska. Places are kept to two decimals (about 1 km): place_counts.py needs no more.
curl -fsS --retry 5 "$BUCKET/observations.csv.gz" | gzip -dc | \
mawk -F'\t' -v OFS='\t' '
  FILENAME=="taxon_map.tsv" { as[$1]=$2; if ($3) grp[$1]=1; next }
  ($7=="research" || $7=="needs_id") && ($6 in as) && $3!="" {
    lat=$3+0; lon=$4+0; t=as[$6]; r="O"
    if (lat>=36 && lat<=71.5 && lon>=-25 && lon<=45 && !(lon>26.5 && lat<41)) { r="E"; e[t]++ }
    else if (lat>=15 && lat<=72 && lon>=-170 && lon<=-50) { r="N"; n[t]++ }
    else if (!($6 in grp)) next
    seen[t]=1
    m = $8 ~ /^[0-9][0-9][0-9][0-9]-[0-9][0-9]/ ? substr($8,6,2)+0 : ""
    print $1, $2, t, $7, r, sprintf("%.2f",lat), sprintf("%.2f",lon), m
  }
  END { for (t in seen) print t " " (e[t]+0) " " (n[t]+0) > "region_counts.tsv" }' \
  taxon_map.tsv - > garden_obs.tsv
wc -l taxon_map.tsv region_counts.tsv garden_obs.tsv
