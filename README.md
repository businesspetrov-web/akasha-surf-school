# Akasha Surf School — booking & operations system

Prototype of the booking, schedule, tab and operations system for **Akasha Surf School** (Perla/Primorsko
and Silistar beaches), built from the discovery interview in `docs/source/`.

**Live prototype:** https://businesspetrov-web.github.io/akasha-surf-school/ — log in at `/login` with any demo role.
The data is sample data kept in your browser; "Нулирай демото" in the top strip restores it. The demo clock
(top strip) is set to Wed 15.07.2026 09:30 so that rules like "24h before" can be seen; change it to test them.

## What is in here

| Path | What |
| --- | --- |
| `docs/BRD.md` · `deliverables/Akasha-BRD-v1.0.docx` | Business requirements (Bulgarian) — rules, roles, acceptance criteria, assumptions |
| `docs/architecture.md` · `supabase/schema.sql` | Technical design and the production database proposal |
| `docs/next-interview.md` · `deliverables/*` | Preparation for the next client session + data-collection templates |
| `docs/source/` | The interview summary (the source of every rule) |
| `docs/dev-brief.md` | Conventions for working on the code |
| `app/lib/domain/` | All business rules as pure, tested functions |
| `app/pages/` | Client site (`/`, `/book`, `/account`, `/umbrellas`, `/events`, `/prices`) and staff workspace (`/staff/**`) |

## Run locally

```powershell
npm install
npm run dev        # http://localhost:3000
npm run test       # business-rule tests
npm run generate   # static build into .output/public
```

Pushing to `main` runs the tests and publishes the site to GitHub Pages (`.github/workflows/pages.yml`).

## Built on

Nuxt 4, Vue 3, Tailwind v4, shadcn-vue, Pinia. The UI kit, design tokens and charts are copied from the
ERP Factory (CoreERP) template; production is planned on the same platform with Supabase
(see `docs/architecture.md`).
