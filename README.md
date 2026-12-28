# Panier

*En français : [LISEZMOI.md](LISEZMOI.md)*

Shared shopping lists for every kind of errand: groceries, hardware, stationery. Panier remembers where each thing is
sold and at what price, then plans the round: which stores to stop at, and what to buy at each. Part of
[descaps.ca](https://potluck.descaps.ca/), with the same accounts and groups. No ads.

- **Type or paste**: "2 L of milk", or a whole list of ingredients. Quantities, aisles and usual stores are worked out.
- **Plan the round**: compare one stop, two, three, with the cost of each and what would have to wait.
- **In the store**: aisles in the order you walk them (drag to change), and everything sold there, whatever the list.
- **Offline**: the app opens and works without a network; changes are sent when it is back, and merged field by field.
- **Specials**: paste the lines of a flyer; each price is compared with those seen before, to tell real deals from others.
- **Shared**, live, with people invited by email, or with a whole Potluck group, a sub-group or some of its people.
- **« My account »** is the same page as in the other apps of descaps.ca: there, each person chooses the picture Panier
  shows in its menu, and the language.
- **Open**: a small API with personal tokens, for Home Assistant or Siri.

## Run it locally

```bash
npm install
cp wrangler.example.toml wrangler.toml
npm run db:local
npm run dev:account
npm run dev
```

Local sign-in needs a `.dev.vars` file with `DEV=1` and any `ACCOUNTS_SECRET`. Open http://localhost:8792 and sign in
with alex@example.test or sacha@example.test: on a local run, the code shows on the page and no email is sent.

## How it works

| Folder | What it holds |
| --- | --- |
| `shared/` | The rules, used by both sides: reading a line, planning, judging a price, merging changes |
| `server/`, `functions/` | The API: Cloudflare Pages Functions, on D1 |
| `src/ui/` | The page: plain TypeScript, no framework |
| `test/` | `npm test`: the rules, the catalogs, and the API under wrangler on throwaway databases |

A basket is a set of small rows (lists, stores, products, items, prices), each with the basket's sequence number at its
last change. A device sends its waiting changes with the last number it saw, and gets back what is newer. Changes hold
only the fields that changed and rows are named by the device, so a change sent twice does nothing more.

An invitation by email (`server/invites.ts`) is Panier's own: it writes nothing in Potluck's groups. The person signs in
with that address and accepts; until then it opens nothing. At most 10 emails a day per account and 3 per address.

## Put it online

1. `cp wrangler.example.toml wrangler.toml`, then `npx wrangler d1 create panier`: put its id in the `DB` block, and the
   shared (Potluck's) database id in the `PL` block.
2. `npm run db:remote` creates the tables (only the migrations not yet applied).
3. `npx wrangler pages project create panier --production-branch main`, then
   `npx wrangler pages secret put ACCOUNTS_SECRET --project-name panier`: the same value as the other apps of descaps.ca.
4. `npm run deploy`.
5. In the dashboard, **Workers & Pages → panier → Custom domains**: add `panier.descaps.ca`. Sign-in needs that domain.

## Automatic deploy

Every merge to `main` is deployed by GitHub Actions (the `deploy` job of `.github/workflows/tests.yml`) once the tests
pass. `npm run deploy` still works by hand. The repository needs these Actions secrets: `CLOUDFLARE_API_TOKEN`
(permissions: Cloudflare Pages Edit and D1 Read) and `CLOUDFLARE_ACCOUNT_ID`, plus `WRANGLER_TOML`, the content of your
`wrangler.toml`: after changing that file, run `gh secret set WRANGLER_TOML < wrangler.toml`.

Migrations stay manual: apply a new one with `npm run db:remote` before merging. A merge that brings one is not deployed
until it is applied; then run the failed job again.

## API

Create a token in Settings, Connections. It opens one basket, and only these:

| Request | Effect |
| --- | --- |
| `GET /api/v1/items` | The items to buy |
| `POST /api/v1/items` with `{"text": "2 L of milk", "list": "Home", "source": "Siri"}` | Adds items, one per line, never twice |
| `POST /api/v1/items/<id>/done` | Ticks one off |
