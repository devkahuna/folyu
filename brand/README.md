# The Folyu brand

The one home of the logo, the colors, the fonts and the pictures. Everything else in this repository is a copy of what's in here, or is built from it. The rules are in [`folyu-brand-guidelines.pdf`](folyu-brand-guidelines.pdf). How the app uses them is in [`docs/design.md`](../docs/design.md).

## Which file do I need?

| For | Take |
|---|---|
| Anything on paper white or off-white | `logo/svg/folyu-wordmark.svg` |
| Anything on deep green | `logo/svg/folyu-wordmark-reversed.svg` |
| The first time somebody meets Folyu | `logo/svg/folyu-tagline.svg`, the name with "Invoice follow-ups you approve" |
| One-color print | `folyu-wordmark-ink`, `folyu-wordmark-white` |
| A small square, under 32 px | `logo/svg/folyu-symbol-small.svg` |
| An app icon or a profile picture | `images/app-icon-1024.png`, `images/avatar-1024.png` |
| X, LinkedIn, an email header, a shared link | `images/cover-x-1500x500.png`, `images/cover-linkedin-1128x191.png`, `images/email-header-1200x176.png`, `images/link-preview.png` |
| Colors and type, for code | `folyu-tokens.css` |
| The fonts, free to use (licenses beside them) | `fonts/` |
| To show somebody how the Dial works | `dial-demo.html` |

`logo/png/` has every logo as a PNG too. Use the drawn files. Typing "Folyu" in a font isn't the logo.

## How it gets into the app

| What | Where the app has it | How it stays the same |
|---|---|---|
| Browser icon, app icon, link picture | `frontend/public/favicon.ico` and `frontend/src/app/(folyu)/` | `npm run brand` copies them from `web/` |
| The front page's icon and link picture | Nowhere. Its build reads `web/` | By itself |
| Colors | `frontend/src/app/globals.css`, `frontend/landing/parts/base.css` | By hand |
| The name | `frontend/src/components/folyu/logo.tsx`, `frontend/landing/parts/logo.html`, `frontend/landing/parts/logo-light.html`, `frontend/landing/three/geo.js` | By hand |
| Fonts, cut down for browsers | `frontend/src/fonts/`, `frontend/landing/fonts/` | `source/web_fonts.py` cuts them |

`tests/unit/brand.test.ts` compares all but the fonts, so `npm test` tells you when something has drifted.

## Changing something

1. Change it in `source/`: colors and shapes are in `geo.py`, the logo files come from `brand.py`, the pictures from `images.py`, the guide from `guidelines.py`. The first line of `brand.py` says what to install and what to run.
2. `npm run brand`
3. `npm test`. It names every place that still has the old value.

**The photographs in *How it works*** are drawn in Blender from `source/photos/`, in this order: `export-dial.mjs` and `sheets.py` make the dial and the letters, `scenes.py` takes the picture, `join.py` puts strips together, and `ground.py` gives the paper exactly the page's color. The results are the `.webp` files in `frontend/landing/images/`.

`source/logo-routes.png` shows the three routes the dial was chosen from.
