# Rendering the rooms with Blender

Needs Blender 5.3 in `/Applications`, Node, and Python with Pillow and numpy (`shrink.py`, `publish.py`, `make-art.py`). Run everything from the repo root.

```sh
node tools/blender/fetch-assets.mjs                 # once: CC0 models, textures, HDRI (about 1 GB, git-ignored)
python3 tools/blender/shrink.py                     # once: 2K, 8-bit copies of the textures (the 4K originals need 8 GB of memory)
node tools/blender/check-plan.mjs                   # after every change in data.js: blocked doors, overlapping furniture
tools/blender/run.sh build A                        # data.js -> tools/blender/build/A.blend, the whole apartment (about 20 s)

# quick look in four directions
tools/blender/run.sh render A-bath flat --small --yaw 0,90,180,-90 --spp 48 --noise 0.05 --out /tmp/p.png

# final: the 360 panorama; the still for "Фото" and the thumbnail is cut out of it ('photo' in camera.py)
tools/blender/run.sh render A-bath pano --small --size 8192 --spp 96 --noise 0.025 --out tools/blender/build/A-bath.png
python3 tools/blender/publish.py A-bath --pano tools/blender/build/A-bath.png

# or with a separate still from another spot in the room, for the living rooms
tools/blender/run.sh render A-living flat --small --cam 4.45,4.95 --yaw 48 --pitch -9 --fov 88 --size 2048x1152 --spp 160 --noise 0.02 --out tools/blender/build/A-living-photo.png
python3 tools/blender/publish.py A-living --pano tools/blender/build/A-living.png --photo tools/blender/build/A-living-photo.png
```

- `export-plan.mjs` exports rooms, doors, windows and furniture from `data.js`.
- `kej.py` helpers and materials, `furniture.py` modelled furniture, `fixtures.py` bathroom, hall and bedroom fittings, `build_room.py` one scene per apartment type (so a view through a door always shows the real next room), `camera.py` camera spot, start direction, exposure and light per room.
- `render_room.py` flat views or the 360 panorama. Yaw 0 = the window wall (top of the plan), + = right, same as `pano.js`.
- `check_coplanar.py` lists faces of different objects that lie on the same plane and overlap; these flicker or show speckles. Run it after every scene change, the total must be 0.
- `publish.py` writes the WebP files and `img/pano/pano-data.js` (door directions computed from the plan).
- Asset list and licences: `ASSETS.md`.
