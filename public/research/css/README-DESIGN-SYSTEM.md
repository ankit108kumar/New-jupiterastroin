# Jupiter Astro Research — Shared CSS Design System

## Scope
This stylesheet system is the single default Light presentation foundation for Kundali analysis pages and popup windows in the New-jupiterastroin repository. It does not introduce theme selection, alternate palettes, dark mode, or theme switching.

The legacy `jupiter-astro` repository is not modified.

## Stylesheet loading order
The protected workspace entry point, `public/24641.html`, loads:

1. `design-tokens.css` — canonical colour, typography, spacing, radius, shadow, control, motion and z-index tokens.
2. `base.css` — scoped workspace foundation, focus treatment and reduced-motion handling.
3. `components.css` — shared buttons, icon buttons, fields, cards, tabs, tables and badges.
4. `window-framework.css` — shared popup backdrop, window, header, body, footer and close-control framework.
5. `research-shell.css` — workspace header and shell; now consumes the shared token bridge.

## Component contract
Use the shared classes for new and migrated UI:

- Buttons: `.ja-btn` with `--primary`, `--secondary`, `--outline`, `--ghost`, `--danger`, `--sm`, `--lg`.
- Icon controls: `.ja-icon-btn`.
- Fields: `.ja-field`, `.ja-field__label`, `.ja-input`, `.ja-select`, `.ja-textarea`.
- Surfaces: `.ja-card`, `.ja-panel`.
- Tabs: `.ja-tabs`, `.ja-tab`.
- Tables: `.ja-table-wrap`, `.ja-table`.
- Status: `.ja-badge` with semantic variants.
- Popup windows: `.ja-window-backdrop`, `.ja-window`, `.ja-window__header`, `.ja-window__title`, `.ja-window__body`, `.ja-window__footer`, `.ja-window__close`.

Feature-specific controls (planet selectors, Nakshatra selectors, year navigation, Dasha hierarchy, transit steppers and chart layouts) should retain their domain-specific geometry and behaviour while inheriting shared tokens and, where appropriate, the button foundation.

## Migration rules
- Do not apply broad global button/input/table selectors to the whole document.
- Do not change JavaScript event handlers, IDs, keyboard shortcuts, data attributes, calculation logic, authentication, sessions, welcome/login/logout or account behaviour as part of CSS migration.
- Keep feature-specific layout and data visualisation in their feature stylesheets.
- Remove duplicate declarations only after the migrated feature has been visually checked.
- Do not use `!important` to conceal cascade conflicts.
- Keep the default Light palette as the only supported design-system palette.

## Current implementation boundary
This change establishes and loads the shared design-system foundation and aligns the workspace shell with its tokens. It does not yet replace every legacy selector in the staged feature stylesheets. Each feature stylesheet and its corresponding markup/JS-generated classes must be migrated in a controlled follow-up, with visual and interaction regression checks. This distinction is important because the Phase 5 migration audit found that the research workspace was not yet mounting all analysis tools.
