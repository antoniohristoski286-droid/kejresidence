# Handoff: rendered 360° views (work in progress)

Branch: `feature/rendered-360`. Live site: https://kej-residence.vercel.app (main, not touched by this branch).

## Goal
Every 360° room matches its unit exactly (sizes, doors, windows, furniture from the plan) and looks like a photo of a real apartment. The first attempt (path tracer in the browser, plain boxes) was rejected as not realistic enough. Rooms are now rendered with Blender Cycles.

## Done
- `data.js`: shared unit data for the site and the renderer. Unit A has a new living room layout and a balcony; the bedroom wardrobe no longer blocks the door.
- `tools/blender/`: the pipeline (see its `README.md`; assets and licences in `ASSETS.md`).
- **One test room: unit A, living room + kitchen.** `img/pano/A-living*.webp`, `img/rooms/A-living*.webp`, `img/pano/pano-data.js`.
- `plan3d.js`: the 2D/3D plan is one WebGL canvas with a depth buffer. It replaces about 250 CSS 3D faces that the browser sorted differently from frame to frame, which caused the flicker when switching 2D/3D.

## Next (after the owner approves the look)
1. The other 11 rooms: A (bedroom, bath, hall), B and C. Bedroom and hall of unit A exist only as simple shells seen through the doors.
2. Before unit B: its TV unit floats in the middle of the room and the wardrobe seems to block the bedroom door in the plan.
3. Remove what is no longer used: `tools/render-panos.html`, `tools/render.js`, the old scans in `img/pano/` and `img/`.
4. Test at desktop and phone sizes, then open the PR for review.

## Conventions
- Copy is in Macedonian with the formal "Ви". The brand is spelled "8-Bit Design".
- Never push to `main` or deploy without the owner's OK. Work on a branch and open a PR.
