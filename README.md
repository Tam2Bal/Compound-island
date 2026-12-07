# Compound Island

A cozy economic island builder in the Mistward. Grow a village of Sprigs, run production chains and trade with two clans.

## Play
Open `index.html` through a web server (GitHub Pages works). Opening the file directly from disk will not work, because the game uses JavaScript modules.

## Publish on GitHub Pages
1. Upload all files to a public repository (keep the `assets` folder).
2. Settings → Pages → Source: "Deploy from a branch", branch `main`, folder `/ (root)`.
3. After a minute the game is live at `https://<your-name>.github.io/<repo-name>/`.

## Files
- `index.html`: page, styles and layout
- `main.js`: game loop and interface
- `world.js`: the 3D island (Three.js, loaded from a CDN)
- `sim.js`: the economy simulation
- `assets/`: goods and season icons

Saves are kept in the browser's local storage.
