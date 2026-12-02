# Zerverless Brand

This directory contains the official Zerverless brand assets.

## Directory

- `logos/horizontal/` — full logo lockup (symbol + wordmark), PNG, black/red/white on solid backgrounds.
- `logos/symbols/` — standalone symbol only, SVG, black/red/white.
- `app-icons/` — PWA and mobile home-screen icons (Apple touch icon, 192/512, maskable).
- `favicons/` — browser favicons (`.ico`, `.png`, `.svg`) and the Safari pinned-tab icon.
- `social/` — Open Graph share image and social avatar.
- `colors/tokens.css` — canonical CSS custom properties for brand and semantic colors.
- `typography/` — typeface and weight usage reference.

> **Known issue:** the SVGs in `logos/symbols/` and `favicons/` are currently rasterized (a PNG embedded inside an SVG wrapper), not true vector paths. They are temporary placeholders — use them as-is for now. They will be replaced with real vector SVGs later.

## Logo Usage

- Use the red logo on white or light backgrounds.
- Use the white logo on red or dark backgrounds.
- Use the black logo for monochrome documents and printing.
- Use the standalone symbol for favicons, application icons, and avatars.

## Colors

- Primary red: `#F62500`
- Black: `#111111`
- White: `#FFFFFF`
- Light fold: `#D9D9D9`

See `colors/tokens.css` for brand and semantic color tokens, and `docs/design-system.md` for full usage guidance.

## Rules

- Do not redraw the logo.
- Do not change its proportions.
- Do not add borders, shadows, gradients, or effects.
- Do not recolor individual parts.
- Do not reduce its opacity.
- Do not modify the fold geometry.
- Use only the official assets in this directory.
