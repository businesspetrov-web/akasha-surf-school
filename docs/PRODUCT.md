<!-- docs/PRODUCT.md -->

# Product

One page on what this is and for whom. `docs/BRD.md` holds the requirements and wins where the two differ.

## What it is

A **booking and operations system for a surf school** on two beaches: lessons, rentals, umbrellas, a small café,
co-working and events, with one running tab per client. Today it is a **clickable prototype**: a static site with sample
data in the browser, used to agree the rules with the client before production is built.

## Who uses it

| Person | What they come for | Where they are |
|---|---|---|
| Client, often a parent, Bulgarian or foreign | to book in two minutes and see what they owe | on the beach, on a phone |
| Reception | to put anyone on the schedule in a minute, sell, take money | standing, interrupted, in sunlight |
| Instructor | who is next, at what level, is the lesson confirmed | wet hands, no time |
| Manager | what the day and the season look like; prices and settings | anywhere |

## What good looks like

- **No double booking.** Instructor, board and time are checked together.
- **One tab.** Everything a client uses lands in one place and is paid once.
- **The rule explains itself**: "2 boards left", "no free instructor", not "error".
- **Two languages, always.** Bulgarian first, English complete.
- **Works on a weak connection.** That is a production requirement (`docs/architecture.md` §11); the prototype only shows
  the idea.

## What it is not

- Not in production: no real clients, payments, e-mails or accounts.
- Not a place to settle an open question by guessing. Those wait for the client in `docs/next-interview.md`.

Next: `docs/DESIGN.md`, `docs/SECURITY.md`, `docs/dev-brief.md`.
