<!-- docs/SECURITY.md -->

# Security: the threat model

What we protect, from whom, and what does not need protecting. **This repository is public**, and what runs today is a
prototype without a server. The design for production is in `docs/architecture.md` §8, §12 and §13.

## Today: the prototype

There is no server, no account and no real person in the data, so there is very little to attack.

| Real risk | What we do |
|---|---|
| Something private lands in this public repository or on the public site | no real names, phones, e-mails, contracts, prices agreed in confidence or keys in code, docs, sample data, commits or screenshots |
| Someone takes the prototype for the real system and types real data in it | the demo strip stays visible; the data stays in that browser |
| A dependency or a workflow is tampered with | the lock file, `npm ci`, the narrow permissions in `.github/workflows/pages.yml` |

**Not a threat here:** switching persona without a password, editing `localStorage`, reading the "manager" screens,
breaking the sample data. It is all meant to be seen. Do not add logins, encryption or rate limits to the prototype.
Reading, testing, building and trying things on a branch need no permission.

The role checks (`canAccess`, the checks inside the domain functions) are still written properly, because production
takes them over. Here they show the rule; they do not protect data.

## Production: what will need protecting

1. **Children's data**, staff notes, emergency contacts, signed waivers.
2. **Money**: the tab, cash, refunds, online payments.
3. **Camera pictures** of people on the beach.
4. **The schedule itself**: a wrong one costs a day of the season.

| Who | How | What must stop them |
|---|---|---|
| Anyone on the internet | mass bookings, guessing accounts | rate limits; the public sees only catalogue data |
| A client | another family's bookings or debt | row-level security: only their own and their children's rows |
| Staff | discounts, refunds, another base's cash | rights checked in the database, an audit log |
| A forged payment notice | "paid" without a payment | the bank's signature is verified; card data never reaches us |

The prototype's code runs in the browser, so **none of its checks may be the only check in production**.

## Stop and ask a person

- before anything real enters the repository: data, documents, keys, client correspondence
- before merging to `main`: it publishes the site at once
- before connecting a real service (payments, e-mail, database, camera)
- if something private is already here: tell them at once. Deleting it in a new commit is not enough
