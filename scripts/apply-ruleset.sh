#!/usr/bin/env bash
set -euo pipefail

pasta="$(dirname "$0")/../.github/rulesets"
repo="${1:-$(gh repo view --json nameWithOwner --jq .nameWithOwner)}"

for file in "$pasta"/*.json; do
  name="$(jq -r .name "$file")"
  id="$(gh api "repos/$repo/rulesets" --jq ".[] | select(.name == \"$name\") | .id")"
  if [[ -n "$id" ]]; then
    echo "Atualizando o ruleset '$name' ($id) em $repo"
    gh api --method PUT "repos/$repo/rulesets/$id" --input "$file" > /dev/null
  else
    echo "Criando o ruleset '$name' em $repo"
    gh api --method POST "repos/$repo/rulesets" --input "$file" > /dev/null
  fi
done
echo "Pronto: https://github.com/$repo/rules"
