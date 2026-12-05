# Handoff: rendered 360° views (work in progress)

Branch: `feature/rendered-360` (draft PR). Live site: https://kej-residence.vercel.app (main, not touched by this branch).

## Goal
Make the 360° room views match each unit exactly: real room sizes, doors, windows and furniture from the plan, looking as realistic as possible. Instead of free scans of other people's homes, each room is **rendered from the unit's own 3D model** with a path tracer in the browser (no Blender install).

## Done in this branch
- `data.js` (new): shared unit data used by both the site and the renderer: `LAYOUTS` (rooms in metres), doors/windows/walls (`computeDoors/Windows/Walls`), `furnishPlan` (furniture, now with a `kind` per item). `index.html` loads it before `app.js`.
- Bigger windows (up to 2.6 m), and a side window for unit B's left facade (`exterior: ['n','w']`), so the kids' room is not windowless. The 2D/3D plan draws vertical windows too.
- `tools/render-panos.html` + `tools/render.js`: builds each apartment (A, B, C) at real scale with three.js, camera at eye height (1.6 m) in a free spot in each room, path-traced with `three-gpu-pathtracer@0.0.23` (three@0.165.0, three-mesh-bvh@0.7.6). The window view is the CC0 Poly Haven HDR `cayley_lookout` (balcony over a lake). It writes:
  - `img/pano/raw/<A|B|C>-<roomId>.png` (raw renders, git-ignored)
  - `img/pano/pano-data.js` (start direction + exact door directions per room, computed from the geometry)
- `tools/render-server.mjs`: tiny Node server that serves the repo and saves the renders (`node tools/render-server.mjs` → http://localhost:4390/tools/render-panos.html).
- `app.js` is already wired to the new per-unit files: `img/pano/<type>-<roomId>.webp` (+ `-preview.webp`), `img/rooms/<type>-<roomId>.webp` (+ `-1280.webp`), and hotspots keyed by the neighbouring room id from `PANO_DATA`.

## Not done yet (next steps)
1. Download the HDR (git-ignored, 25 MB) into `tools/assets/`:
   `curl -o tools/assets/cayley_lookout_4k.hdr https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/cayley_lookout_4k.hdr`
2. Run the server, open the render page, click **Брз преглед** and check one room (look at the saved `img/pano/raw/*.png`). A first preview worked: the geometry and door directions were correct. It still needs a lighting/exposure check after the bigger windows.
3. Render all 12 rooms: **Рендерирај и зачувај**, about 300–400 samples at 3072 width (~2 min per room on an M-series Mac). Keep the tab in the foreground, or rely on the MessageChannel yield already in the loop.
4. Convert each raw PNG (ffmpeg + cwebp):
   - denoise: `ffmpeg -i raw/X.png -vf nlmeans=s=3 X_dn.png`
   - panorama: `cwebp -q 80 -resize 4096 2048` → `img/pano/X.webp`, and `-resize 1024 512 -q 60` → `img/pano/X-preview.webp`
   - room photo: `ffmpeg -i img/pano/X.webp -vf "v360=e:flat:yaw=<yaw from pano-data.js>:pitch=-6:h_fov=108:v_fov=72:w=2048:h=1152"` → `img/rooms/X.webp` and a 1280-wide copy `X-1280.webp`
5. Delete the old scan files that are no longer used (`img/pano/{living,bedroom,kids,bath,hall,studio}*.webp`, `img/{living,bedroom,...}.webp`) and update the README/About text (the 360° views are now rendered from the plan, not Poly Haven scans; only the window view is the Poly Haven HDR).
6. Test the site at desktop and phone sizes: building → floor → apartment → 360° → door hotspots → "Фото". Then open the PR for review.

## Conventions
- Copy is in Macedonian with the formal "Ви". The brand is spelled "8-Bit Design".
- Never push to `main` or deploy without the owner's OK. Work on a branch and open a PR.
