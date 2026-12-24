<!-- docs/DESIGN.md -->

# Design

How a screen should look, behave and speak. The conventions are in `docs/dev-brief.md` ("UI rules", "i18n"); this page
is the reasoning.

## Principles

1. **Phone first, in the sun, with one hand.** Large targets, strong contrast, few steps.
2. **The next step is obvious.** One main action per screen.
3. **Calm and professional.** The sea is in the colours, not in decorations.
4. **Say the reason.** A blocked action tells which rule blocks it and what is possible instead.
5. **The same thing looks the same** for clients and for staff.

## Which component

| Need | Use |
|---|---|
| start of a page | `PageHeader`, actions in its `#actions` slot |
| a figure / a chart | `StatCard` / `app/components/charts/*` |
| a status | `StatusPill` |
| nothing to show | `EmptyState`, with what to do next |
| an explanation | `InfoHint`, hidden until hover |
| choosing a client | `ClientPicker` |
| confirm / result | `AlertDialog` / `toast`; never `alert()` or `confirm()` |
| buttons, fields, sheets | `app/components/ui/*` |

## Details that are easy to miss

- **320 px is a real width.** The page never scrolls sideways.
- **English runs longer or shorter than Bulgarian.** Look at both.
- **Colours come from the tokens** in `app/assets/css/tailwind.css`: teal is primary, indigo and sun are accents.
- **Time is the demo clock**, never the device's clock.
- **Times and prices are what people look for**: big, aligned, always with a unit.

## Words

Every visible text is a key in both languages. Short and friendly to clients, short and exact to staff. An error names
the reason in human words and never blames.
