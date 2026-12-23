#!/bin/sh
# Помошник:  tools/blender/run.sh build A living   |   tools/blender/run.sh render A-living flat --yaw 0,90 ...
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
B=/Applications/Blender.app/Contents/MacOS/Blender
case "$1" in
  build)
    mkdir -p "$HERE/build"
    node "$HERE/export-plan.mjs" "$2" > "$HERE/build/plan-$2.json"
    exec "$B" -b --factory-startup --disable-autoexec --python-exit-code 1 -P "$HERE/build_room.py" -- "$2" "$3" ;;
  render)
    S="$2"; shift 2
    exec "$B" -b "$HERE/build/$S.blend" --factory-startup --disable-autoexec --python-exit-code 1 -P "$HERE/render_room.py" -- "$@" ;;
  *) echo "run.sh build A living | run.sh render A-living flat|pano ..."; exit 1 ;;
esac
