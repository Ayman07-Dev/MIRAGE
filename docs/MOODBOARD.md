# MIRAGE — Theme Mood Board

Three switchable palettes, one design system. Every colour on the site routes through
CSS custom properties (`styles.css` / `auth.css`); each palette is a variable override
block in `themes.css`. The choice persists in `localStorage.mirage_theme` and applies
pre-paint via an inline bootstrap in each `<head>`, so there is never a flash of the
wrong palette.

Switcher: the `●◐● THEME` pill in every header (nav, drawer, login, portal, verify-email).

---

## 1 · Violet — *Ultraviolet Mirage* (default)

**Mood:** the mirage itself. Night desert, heat shimmer, a signal bleeding through
ultraviolet dark. The original acid-green lab re-read as a dream rather than a terminal.

| Role | Token | Hex |
|---|---|---|
| Ink / page | `--ink` | `#0a0714` |
| Panel | `--panel` | `#120d20` |
| Primary accent | `--acid` | `#c084fc` (orchid) |
| Secondary | `--cyan` | `#7aa7ff` (periwinkle) |
| Highlight | `--mag` | `#ff5fc8` (magenta) |
| Type | `--text` | `#efe9ff` |

- Terrain canvas glows periwinkle at the horizon, orchid grid rails, magenta shimmer.
- Hero reflection and motes re-sample the live palette (`pixPalette()` in `main.js`).
- References: awwwards purple-gradient work (`#7B19C8`, `#9743D9`, `#DC94DE`).

## 2 · Signal — *Acid Terminal* (original brand)

**Mood:** the shipped MIRAGE identity. CRT green on near-black, a lab that hums.

| Role | Token | Hex |
|---|---|---|
| Ink / page | `--ink` | `#06060a` |
| Primary accent | `--acid` | `#c8ff2e` |
| Secondary | `--cyan` | `#35e7ff` |
| Highlight | `--mag` | `#ff2d7a` |
| Dim type | `--dim` | `#7c7c8a` (raised from `#5c5c67` for AA) |

## 3 · Daylight — *Crimson Paper* (light)

**Mood:** a printed lab manifest. Warm paper stock, wine-black type, crimson seals —
the lab by day, ink still wet.

| Role | Token | Hex |
|---|---|---|
| Paper / page | `--paper` | `#f8f3f1` |
| Primary accent | `--acid` | `#a01226` (burgundy) |
| Type | `--text` | `#2b1116` (wine-black) |
| Dim type | `--dim` | `#6b4046` |

- Ambient `.bgwash` layer + calmed scanlines/orbs; box-shadows off on paper.
- Outlined display type (`.stroke`, `.foot__word`) gets a heavier stroke on paper so
  hollow words stay legible.

---

## Texture layers (theme-aware, all palettes)

| Layer | Where | What |
|---|---|---|
| `.bgwash` | `index.html` ambient | slow radial wash in `--acid`/`--cyan` |
| `.grain` | global | film noise overlay |
| `.scanlines` | global | CRT line texture (calmed on paper) |
| Terrain canvas | `main.js` | perspective grid, horizon glow, heat shimmer — samples live tokens on `mirage:theme` |
| Motes | `index.html` `--mc` | floating pixels in the accent family |
| Shimmer sweep | `.btn--fill::after` | diagonal light pass on filled buttons |

## Accessibility

Automated WCAG contrast audit over all text nodes (alpha-composited against the
stacked background chain, stroke-only type measured by stroke colour):

| Theme | Fails |
|---|---|
| Violet | **0** |
| Signal | **0** |
| Daylight | **0** |

## Migration

- `heat` (retired palette) → `violet`, in `theme.js` and all four inline bootstraps.
- `--wash` token added to every palette for the ambient background layer.
