---
name: verify
description: Proves a change to the Akasha Surf School prototype works in the running app, end to end, as the role that uses it. Use before calling any change to pages, business rules, texts or sample data done, and before opening or updating a pull request. Not for changes to docs or tests alone.
user-invocable: true
---

# Verify a change

Passing tests are not the end. The change is done when it was seen working in the running app and when an honest
attempt to break it failed. Everything here is sample data in your own browser, so try things freely.

## 1. Know what must be true

Read the diff (`git diff origin/main...HEAD`, plus what is not committed) and write down, in one or two sentences, what
a user can do now, which roles it touches, and what must not have changed. The rule behind it is in `docs/BRD.md`.

## 2. Run the cheap checks

If someone else's dev server runs from this folder, do all of this in a separate git worktree. The commands below rewrite
`.nuxt` and would break the pages they are looking at (`docs/dev-brief.md`, "Working together").

```bash
node --version       # 24, as in .github/workflows/pages.yml; on Node 22 `npm ci` fails with a lock-file error
npm ci               # only when node_modules is missing or package-lock.json changed
npm run test
npm run type-check
```

If something fails, find the cause and re-run only what failed (`npx vitest run <file>`).

## 3. Start the app

```bash
npx nuxt dev --port 3105
```

## 4. Walk the changed flow in a browser

1. Open `http://localhost:3105/login` and pick a persona with one click: manager, reception, instructor or client.
2. The demo clock is Wed 15.07.2026 09:30. Change it in the top strip when a rule depends on time, for example
   "24 hours before".
3. Do what the user would do, from the menu.
4. Look at **every** place that shows the result: the client's account, the schedule, the tab, the day's cash, the
   notifications.
5. Reload. The change must still be there. "Нулирай демото" restores the sample data.
6. Switch the language to EN and look at the same screen: no Bulgarian left over, no raw key such as `nav.pos`.

## 5. Try to break it

At least three of these, as the change requires:

- the same slot booked twice; the last free board or instructor; a lesson that ends after closing time
- cancelling just before and just after the 24-hour limit; bad weather; a no-show
- a child under a parent's account; a client without a signed waiver; a client who owes money
- empty, whitespace-only, zero and negative input; two quick clicks on the button that saves
- a role that must not see the page: it is missing from the menu **and** its address is blocked
- 320 px width: the page never scrolls sideways; the browser console shows no errors

## 6. Before the pull request

Stop your own dev server first; the build uses the same `.nuxt`.

```bash
npx nuxt generate    # the same static build GitHub Pages publishes
```

There is no server in this prototype. Payments, e-mails and the camera are simulated: say "simulated", not "works".

## 7. Report

Say what was run and what it showed, per step, with the persona and the values used. If something fails, give the exact
error and the step, fix the cause, and go again from step 2.
