# Buddy-Bank design system

`frontend/src/theme/tokens.ts` is the palette source. React Navigation, system status bar, screens, cards, controls and CSS-free React Native styles consume the resolved scheme. Appearance is a device-local preference, not tied to the account; the navigation tree waits for the startup read. Light/Dark override System. Native launch transitions can still vary by runtime.

| Role | Light | Dark |
| --- | --- | --- |
| Background | `#F6F8F7` | `#111714` |
| Surface / navigation | `#FFFFFF` | `#1E2822` |
| Secondary / input | `#EDF2EF` | `#26332B` |
| Text / muted and placeholder | `#14231B` / `#526355` | `#F1F5F3` / `#A4B0A9` |
| Brand / text on brand | `#00723F` / `#FFFFFF` | `#36D98B` / `#102219` |
| Positive / danger / warning | `#00723F` / `#AD2828` / `#805309` | `#68E5A5` / `#FF827F` / `#FFD080` |
| Divider / border / skeleton | `#DDE5DF` | `#34443A` |
| Selected / disabled | `#D8EEE1` / `#E4EAE6` | `#1D4432` / `#303B33` |

- Use native system type: display amount 30, screen 25, nav 17, section 19, card 16, body/button 15, secondary 14, caption 12, tab 11. Do not disable platform text scaling. Prefer semibold for emphasis and tabular numerals for monetary values.
- Spacing: 4/8/12/16/20/24/32 pt. Start at 16–20 pt screen padding, 16 pt cards, 8–12 pt related gaps, 20–24 pt section gaps, and 12–16 pt radius. Use `Screen` and only the safe-area edges not owned by the surrounding navigator.
- Reuse Card, AccessiblePressable, StateView, Skeleton and route-specific rows. New actions should provide 44 × 44 pt targets, pressed and disabled states, explicit roles, and selected state where applicable. Icons supplement text and use Ionicons for new controls. Avoid grouping interactive card children into a single accessibility element.
- Financial rows reserve a flexible, `minWidth: 0` title column. Stack amounts for ≤375 pt, font scale ≥1.25, or large formatted amounts. Metadata belongs below the title, not in the amount column. Verify layout on device; thresholds alone do not establish accessibility.
- Use distinct gross obligations and informational net. Use “You owe / You are owed” for the viewing account, “Owes / Is owed” for another member, and “Settled up” for zero. Use two decimals and signs where appropriate. Pending payments do not modify confirmed balances. Recorded dates are not purchase dates. Incomplete data produces unavailable states, not estimated financial totals.

## Phase 11.6 additions

`PasswordInput` places a 44 pt visibility control inside the input surface. Settings uses native grouped rows with chevrons only for navigation, while the appearance screen uses radio rows with miniature palette previews. Profile shows read-only fields and links to the existing edit route. English remains the only UI language until a complete translation is available.
