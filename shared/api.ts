// The API's answers, shared by the server and the page.
import type { Row } from './model.ts';

export interface Ok {
  ok: true;
}
export interface ErrorResponse {
  error: string;
  code: string;
}
export type ShareKind = 'group' | 'family' | 'member';
export interface ShareTarget {
  kind: ShareKind;
  id: string;
}
export interface BasketView {
  id: string;
  name: string;
  /** Mine: I may rename it, share it and delete it. */
  owner: boolean;
  /** Opened by an invitation I accepted: I may leave it. */
  guest: boolean;
}
/** An invitation waiting for me. */
export interface InviteView {
  basket: string;
  name: string;
  /** The owner's address. */
  from: string;
}
/** Someone the owner invited. */
export interface InvitedView {
  email: string;
  accepted: boolean;
}
export interface SessionView {
  enabled: boolean;
  signedIn: boolean;
  /** The account's id: the device's copy is kept under it. */
  id: string | null;
  email: string | null;
  /** The address of the account's picture in Panier. */
  image: string | null;
  lang: string | null;
  baskets: BasketView[];
  invites: InviteView[];
}
export interface SyncView {
  seq: number;
  rows: Row[];
}
export interface ShareGroup {
  id: string;
  name: string;
  families: { id: string; name: string }[];
  people: { id: string; name: string }[];
}
export interface TokenView {
  id: string;
  name: string;
  created: string;
  used: string | null;
}
