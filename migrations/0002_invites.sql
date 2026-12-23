-- People invited to a basket by email, apart from Potluck's groups. An invitation waits until someone signed in with
-- that address (confirmed) accepts it: from then on, it is that account's.
CREATE TABLE basket_invites (
  basket_id TEXT NOT NULL REFERENCES baskets(id) ON DELETE CASCADE,
  email     TEXT NOT NULL,              -- lowercase
  account   TEXT,                       -- who accepted; NULL = waiting
  created   TEXT NOT NULL,
  PRIMARY KEY (basket_id, email)
);
CREATE INDEX basket_invites_email ON basket_invites(email);
CREATE INDEX basket_invites_account ON basket_invites(account);
