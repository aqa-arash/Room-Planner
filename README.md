# Room Planner

A to-scale room planner that runs entirely in the browser. No account, server or AI calls.

## Publish
`npm install && npm run build`, then upload `dist/index.html` to any static host
(GitHub Pages, Netlify, Cloudflare Pages). The file also opens straight from disk.

## Develop
`npm test` runs the model tests. `npm start` serves `src/` as ES modules.

    src/core/    geometry, walls, items, collision, catalog, validation (no DOM)
    src/state/   project store, undo/redo, browser storage
    src/io/      file download and furniture import
    src/render/  floor plan, 3D renderer, furniture shapes, thumbnails
    src/ui/      canvas interaction, actions, dialogs, side panels
    src/main.js  wiring

## Furniture import formats
- CSV: header `name,width,depth,height,elevation,color,shape,doors` (cm)
- JSON: one object, an array, or `{ "furniture": [...] }` with the same fields
- OBJ / STL: up to 5,000 triangles; choose units and up axis. Textures are ignored.

Shapes: box, sofa, bed, chair, table, cabinet, shelves, appliance, rug, plant.

## Limits
Data lives in one browser (about 5 MB); detailed 3D models use it up fastest.
Walls are straight. Checks are planning aids, not a substitute for measuring.
