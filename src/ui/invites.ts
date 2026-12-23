// Invitations waiting for the person signed in: shown at the top of every page until accepted or declined.
import { api } from './api.ts';
import { esc, toast } from './dom.ts';
import { h, tx } from './lang.ts';
import * as S from './store.ts';

export const invitesHtml = (): string =>
  (S.session?.invites ?? [])
    .map(
      i =>
        `<section class="card invite"><p>${h('invite.waiting', { from: i.from, name: i.name })}</p><div class="acts"><button type="button" class="btn ghost" data-decline="${esc(i.basket)}">${h('invite.decline')}</button><button type="button" class="btn" data-accept="${esc(i.basket)}">${h('invite.accept')}</button></div></section>`,
    )
    .join('');

/** A click on an invitation's button: true when it was one. `redraw` draws the whole page again. */
export function inviteClick(t: Element, redraw: () => void): boolean {
  const b = t.closest<HTMLButtonElement>('[data-accept],[data-decline]');
  if (!b) return false;
  const yes = b.dataset.accept,
    id = yes ?? b.dataset.decline!;
  b.disabled = true;
  (async () => {
    await api(yes ? 'POST' : 'DELETE', `/invites/${id}`, yes ? {} : undefined);
    await S.loadSession();
    if (yes && S.session?.baskets.some(x => x.id === id)) S.openBasket(id);
    await S.sync();
    redraw();
    toast(tx(yes ? 'invite.accepted' : 'invite.declined'));
  })().catch((e: Error) => {
    b.disabled = false;
    toast(e.message, undefined, true);
  });
  return true;
}
