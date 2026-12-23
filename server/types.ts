// The environment and the request bodies.
export interface Env {
  DB: D1Database;
  /** The shared database of descaps.ca (Potluck's): the accounts, their sessions and addresses, and the groups. */
  PL?: D1Database;
  /** The secret every app of descaps.ca holds: it keys the emailed codes and decrypts the mail key. */
  ACCOUNTS_SECRET?: string;
  COOKIE_DOMAIN?: string;
  /** '1' on a local run: without a mail key, the codes are shown on the page instead of emailed. */
  DEV?: string;
  /** '1' with DEV=1 (the tests): new passwords are not checked against known breaches, so nothing leaves the machine. */
  OFFLINE?: string;
}
/** An untrusted JSON body: each handler reads the fields it needs and checks them. */
export type Body = Record<string, unknown>;
