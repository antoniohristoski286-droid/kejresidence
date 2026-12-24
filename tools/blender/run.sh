#!/bin/sh
# Помошник:  tools/blender/run.sh build A   |   tools/blender/run.sh render A-bath flat --yaw 0,90 ...
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
B=/Applications/Blender.app/Contents/MacOS/Blender
mkdir -p "$HERE/build"
ONE="/usr/bin/lockf -k $HERE/build/gpu.lock"             # еден рендер во исто време: вториот чека (два заедно паѓаат без меморија)
case "$(ps -o command= -p $PPID)" in lockf\ *gpu.lock*|/usr/bin/lockf\ *gpu.lock*) ONE="" ;; esac      # веќе пуштено под истата брава: да не се чека себеси
case "$1" in
  build)
    node "$HERE/export-plan.mjs" "$2" > "$HERE/build/plan-$2.json"
    exec "$B" -b --factory-startup --disable-autoexec --python-exit-code 1 -P "$HERE/build_room.py" -- "$2" ;;
  render)
    T="${2%%-*}"; R="${2#*-}"; shift 2                     # A-bath = сцена A, соба bath
    exec $ONE "$B" -b "$HERE/build/$T.blend" --factory-startup --disable-autoexec --python-exit-code 1 -P "$HERE/render_room.py" -- "$@" --room "$R" ;;
  tower)                                              # целата зграда: tower.py
    shift
    exec $ONE "$B" -b --factory-startup --disable-autoexec --python-exit-code 1 -P "$HERE/tower.py" -- "$@" ;;
  *) echo "run.sh build A | run.sh render A-bath flat|pano ..."; exit 1 ;;
esac
