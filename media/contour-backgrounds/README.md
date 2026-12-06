# Contour Line Backgrounds

Contour (elevation) line images for wallpapers, slides and page backdrops, from invented terrain or real places anywhere on Earth. Exports PNG or SVG at any size.

Presets recreate the contour maps of the [Bergluft](https://simson.io/quarto-revealjs-themes/) slide theme (title and section slides): faint lines, a radial edge fade and 1050 × 700 output. The SVG can replace the theme's `svg/contours.svg` or `svg/contours-dark.svg`.

Real terrain is fetched in the browser from [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (public, no key), only the few tiles covering the area in view, at a zoom that matches the view width. `dem/world.png` is just the small land mask for the overview map.
