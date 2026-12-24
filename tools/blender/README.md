# Rendering the rooms with Blender

Needs Blender 5.3 in `/Applications`, Node, and Python with Pillow and numpy (`shrink.py`, `publish.py`, `make-art.py`). Run everything from the repo root.

```sh
PY=python3                                          # any Python that has Pillow and numpy
node tools/blender/fetch-assets.mjs                 # once: CC0 models, textures, HDRI (about 1 GB, git-ignored)
$PY tools/blender/shrink.py                         # once: 2K, 8-bit copies of the textures (the 4K originals need 8 GB of memory)
node tools/blender/check-plan.mjs                   # after every change in data.js: blocked doors, overlapping furniture
tools/blender/run.sh build A                        # data.js -> tools/blender/build/A.blend, the whole apartment (about 20 s)

# must end with COPLANAR_TOTAL 0
/Applications/Blender.app/Contents/MacOS/Blender -b tools/blender/build/A.blend --factory-startup --disable-autoexec -P tools/blender/check_coplanar.py

# quick look in four directions
tools/blender/run.sh render A-bath flat --small --yaw 0,90,180,-90 --spp 48 --noise 0.05 --out /tmp/p.png

# final: the 360 panorama (10 to 20 minutes) and a still from a corner of the room for "Фото" and the thumbnail
tools/blender/run.sh render A-bath pano --small --size 8192 --spp 96 --noise 0.025 --out tools/blender/build/A-bath.png
tools/blender/run.sh render A-bath flat --small --cam 1.95,5.75 --yaw=-38 --pitch=-20 --fov 94 --size 2048x1152 --spp 128 --noise 0.025 --out tools/blender/build/A-bath-photo.png
$PY tools/blender/publish.py A-bath --pano tools/blender/build/A-bath.png --photo tools/blender/build/A-bath-photo.png
```

Without `--photo` the still is cut out of the panorama ('photo' in `camera.py`). Only one render runs at a time: `run.sh` makes a second one wait, because two together run out of graphics memory.

- `export-plan.mjs` exports rooms, doors, windows and furniture from `data.js`.
- `kej.py` helpers and materials, `furniture.py` modelled furniture, `fixtures.py` bathroom, hall and bedroom fittings, `build_room.py` one scene per apartment type (so a view through a door always shows the real next room), `camera.py` camera spot, start direction, exposure and light per room; `west` keeps the lake outside the left wall window when it is seen from another room.
- `render_room.py` flat views or the 360 panorama. Yaw 0 = the window wall (top of the plan), + = right, same as `pano.js`.
- `check_coplanar.py` lists faces of different objects that lie on the same plane and overlap; these flicker or show speckles. Run it after every scene change, the total must be 0.
- `publish.py` writes the WebP files and `img/pano/pano-data.js` (door directions computed from the plan).
- `depth.py` writes `img/pano/<type>-<room>-depth.png`, the distance from the camera to every point. The site uses it to walk through the doors. It needs no GPU; run it for each apartment type after every scene change: `/Applications/Blender.app/Contents/MacOS/Blender -b tools/blender/build/A.blend --factory-startup --disable-autoexec -P tools/blender/depth.py`
- `tower.py --sun elevation,azimuth,strength` renders the building in daylight; the exact settings are at the top of `publish_stage.py`.
- Asset list and licences: `ASSETS.md`.

## Walking files

After every scene change, for each apartment type (shown for A):

1. `tools/blender/run.sh render A-living doors --small --size 4096 --spp 16 --noise 0.05 --out tools/blender/build/doors` renders one panorama in the middle of each door (about 2 minutes each; existing files are skipped, so delete the old ones first).
2. `/Applications/Blender.app/Contents/MacOS/Blender -b tools/blender/build/A.blend --factory-startup --disable-autoexec -P tools/blender/export_mesh.py` writes the simplified shapes and what each panorama can see (about 1 minute, no GPU).
3. `python3 tools/blender/bake_walk.py A` (needs numpy and Pillow) matches the brightness of the panoramas and writes `img/walk/`.
