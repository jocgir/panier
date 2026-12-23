-- Panier. The accounts and groups are Potluck's (binding PL); here, an account or a group is only its id.

-- A basket: what a household (a cottage, a team…) shares. It holds the lists, stores, products and prices.
CREATE TABLE baskets (
  id      TEXT PRIMARY KEY,
  owner   TEXT NOT NULL,
  name    TEXT NOT NULL,
  seq     INTEGER NOT NULL DEFAULT 0,   -- grows with each change: a device asks for what came after the last it saw
  created TEXT NOT NULL
);
CREATE INDEX baskets_owner ON baskets(owner);

-- The groups, sub-groups (families) and people of Potluck a basket is shared with.
CREATE TABLE basket_shares (
  basket_id TEXT NOT NULL REFERENCES baskets(id) ON DELETE CASCADE,
  kind      TEXT NOT NULL,              -- group, family, member
  target    TEXT NOT NULL,
  group_id  TEXT NOT NULL,
  PRIMARY KEY (basket_id, target)
);
CREATE INDEX basket_shares_target ON basket_shares(target);

-- Everything in a basket: one JSON object per row, checked by shared/model.ts. Nothing is erased (a row gets gone=1),
-- so that a device that was offline learns of it.
CREATE TABLE rows (
  basket_id TEXT NOT NULL REFERENCES baskets(id) ON DELETE CASCADE,
  kind      TEXT NOT NULL,              -- list, store, product, item, price
  id        TEXT NOT NULL,              -- made by the device: sending the same change twice changes nothing
  data      TEXT NOT NULL,
  seq       INTEGER NOT NULL,
  PRIMARY KEY (basket_id, kind, id)
);
CREATE INDEX rows_seq ON rows(basket_id, seq);

-- Personal tokens for Home Assistant, Siri Shortcuts, other apps: one basket each. Only the hash is kept.
CREATE TABLE tokens (
  id        TEXT PRIMARY KEY,
  hash      TEXT NOT NULL UNIQUE,
  account   TEXT NOT NULL,
  basket_id TEXT NOT NULL REFERENCES baskets(id) ON DELETE CASCADE,
  name      TEXT NOT NULL,
  created   TEXT NOT NULL,
  used      TEXT
);
CREATE INDEX tokens_account ON tokens(account, basket_id);
