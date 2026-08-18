#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
project_dir="$(dirname "$script_dir")"
dist_dir="$project_dir/dist"
package_file="$dist_dir/TokenTrail-Extension-0.1.0.zip"

mkdir -p "$dist_dir"
rm -f "$package_file"

cd "$project_dir"
zip -q -r "$package_file" \
  manifest.json core.js background.js content.js \
  popup.html popup.css popup.js \
  dashboard.html dashboard.css dashboard.js \
  assets/icon-16.png assets/icon-32.png assets/icon-48.png assets/icon-128.png \
  PRIVACY.md LICENSE

echo "$package_file"
