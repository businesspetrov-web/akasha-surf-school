<!-- CLAUDE.md -->

# Akasha Surf School: working rules

A Nuxt 4 prototype (static site, sample data in the browser) of a booking and operations system. Answer Pavel in
Bulgarian; code, comments and docs are in English, except the Bulgarian client documents.

**This repository and its site are public.** Nothing private goes in: no real people, no keys, no client
correspondence. The interview summary and the client documents that are already here are not a precedent; ask before
adding more.

## Read first

| What | Where |
|---|---|
| **the conventions of the code** | `docs/dev-brief.md`; its "Working together" part is for several agents sharing one folder |
| who it is for and what good looks like | `docs/PRODUCT.md` |
| how it looks and speaks | `docs/DESIGN.md` |
| what is a real threat and what is not | `docs/SECURITY.md` |
| the requirements (Bulgarian) | `docs/BRD.md` |
| the design for production | `docs/architecture.md` |

## Commands

```bash
npm run dev          # http://localhost:3000
npm run test
npm run type-check
npm run generate     # the static build
```

Node 24, as in `.github/workflows/pages.yml`.

## How a change is finished

- **Verify before "done":** run the `verify` skill (`.claude/skills/verify/SKILL.md`) for every change that is not docs
  or tests alone, and report what was run and what it showed.
- **Review before the pull request:** run the `code-review` skill over your own diff and fix what it finds.
- **Fix causes, not symptoms.** A business rule changes in `app/lib/domain/`, with a test, never in a page.
- **Look before asking:** the BRD, the interview summary, the pull request. An open business question goes to
  `docs/next-interview.md`.
- **Ask first, always:** merging to `main` needs an explicit yes from Pavel, because it publishes the site.
