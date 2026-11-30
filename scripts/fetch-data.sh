#!/usr/bin/env bash
set -euo pipefail

data_dir=${1:?Supply a directory for the temporary benchmark data}
mkdir -p "$data_dir"
pii_url=https://huggingface.co/datasets/ai4privacy/pii-masking-200k/resolve/7c22e6816b8fc24b7781e9f4e22016c698842dd0/english_pii_43k.jsonl
adult_url=https://archive.ics.uci.edu/static/public/2/adult.zip
curl -fLsS --retry 2 --max-time 180 -w 'AI4Privacy HTTP %{http_code}, %{size_download} bytes\n' \
  "$pii_url" -o "$data_dir/ai4privacy-english.jsonl"
curl -fLsS --retry 2 --max-time 60 -w 'UCI HTTP %{http_code}, %{size_download} bytes\n' \
  "$adult_url" -o "$data_dir/adult.zip"
printf '%s  %s\n' \
  1a7aac12051b87390a18fe8ece2010cfa8c1631e0b69c46e6ed5a995b374a7f8 "$data_dir/ai4privacy-english.jsonl" \
  7537312dd56c2b98035880805ce99e68183a30ee468aa5329d6df0fbb3cc21bb "$data_dir/adult.zip" \
  | sha256sum -c -
wc -l "$data_dir/ai4privacy-english.jsonl"
