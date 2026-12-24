# Handoff: Kej Residence redesign

Branch: `feature/rendered-360`. Live site: https://kej-residence.vercel.app (`main`, not touched by this branch).

## What changed
- **Home screen:** the photo is replaced by a Blender render of the building, made from the same plans as the apartments. Lit windows are free apartments. `stage.js` draws it, `home.js` holds the interaction and the guide, `home.css` the look.
- **Rooms:** all 12 rooms are rendered from the plans in `data.js` (sizes, doors, windows, furniture). `plan3d.js` draws the 2D/3D plan on one canvas.
- **Day, sunset, night:** `setMood` in `home.js`. Day is its own render, night is the sunset render darkened in the shader. The 360° rooms stay in daylight.
- **Walking between rooms:** `pano.js` turns each panorama into real space with the `-depth.png` files and moves the camera through the door. After a plan change run `tools/blender/depth.py` too.
- **Navigation:** the browser's Back button goes one step back (room, plan, floor, building). Links such as `#stan-8A` and `#stan-8A-360` open an apartment directly.

## How to change things
- Prices, statuses and plans: `data.js`. After a plan change, render its rooms again (`tools/blender/README.md`) and the building (`tower.py`, `publish_stage.py`).
- `TOWER` in `stage.js` and the numbers at the top of `tools/blender/tower.py` must match.
- On a 16 GB Mac only one render fits in memory. `tools/blender/run.sh` already takes turns; do not start Blender next to it.

## Not done
- The form does not send anything yet (`submitInquiry` in `app.js`).
- Not tested on a real phone: moving the phone to look around, swiping the panel closed, speed on weak phones.

## Conventions
- Copy is in Macedonian with the formal "Ви". The brand is spelled "8-Bit Design".
- Never push to `main` or deploy without the owner's OK. Work on a branch and open a PR.
