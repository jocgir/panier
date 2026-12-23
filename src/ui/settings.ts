// « The basket » (#settings): its name, whom it is shared with, its lists and stores, the other baskets, and the
// connections (tokens) for Home Assistant, Siri Shortcuts and other tools.
import type { BasketView, InvitedView, Ok, ShareGroup, ShareTarget, TokenView } from '../../shared/api.ts';
import { usualAisles } from '../../shared/guess.ts';
import { GLYPHS, type Change, type Glyph } from '../../shared/model.ts';
import { api } from './api.ts';
import { COLORS, shop } from './art.ts';
import { $, confirmed, dialog, esc, toast, uid } from './dom.ts';
import { grip, onSort } from './drag.ts';
import { h, tx, type MessageKey } from './lang.ts';
import * as S from './store.ts';
import { aisleName } from './tour.ts';

const newStore = (name: string, glyph: Glyph, pos: number): Change => ({
  kind: 'store',
  id: uid(),
  set: { name, glyph, color: COLORS[glyph], aisles: usualAisles(glyph).map(aisleName), pos },
});
/** What a new basket starts with: two lists and the usual stores, to rename or remove. */
const starter = (): Change[] => [
  ...(['house', 'projects'] as const).map((k, i): Change => ({ kind: 'list', id: uid(), set: { name: tx(`start.${k}`), pos: i } })),
  ...(['food', 'star', 'tool', 'pill'] as const).map((g, i) => newStore(tx(`glyph.${g}`), g, i)),
];
export async function createBasket(name: string): Promise<void> {
  const b = await api<BasketView>('POST', '/baskets', { name, changes: starter() });
  S.session!.baskets.push(b);
  S.openBasket(b.id);
  await S.sync();
}

export const settingsPage = (): string => {
  const b = S.basket()!;
  return `<div class="set"><h2 class="big">${esc(b.name)}</h2>
<section class="card"><h2>${h('set.lists')}</h2><ul id="sLists" data-sort="lists" class="rows"></ul><form data-new="list"><input id="nList" maxlength="60" placeholder="${h('set.newList')}" aria-label="${h('set.newList')}"><button class="btn">${h('common.add')}</button></form></section>
<section class="card"><h2>${h('set.stores')}</h2><p class="hint">${h('set.storesHint')}</p><ul id="sStores" data-sort="stores" class="rows"></ul><form data-new="store"><input id="nStore" maxlength="60" placeholder="${h('set.newStore')}" aria-label="${h('set.newStore')}"><select id="nGlyph" aria-label="${h('set.kind')}">${GLYPHS.map(g => `<option value="${g}">${h(`glyph.${g}` as MessageKey)}</option>`).join('')}</select><button class="btn">${h('common.add')}</button></form></section>
${b.owner ? `<section class="card"><h2>${h('set.share')}</h2><p class="hint">${h('set.shareHint')}</p><ul id="sInvited" class="rows"></ul><form data-new="invite"><input id="nInvite" type="email" autocomplete="off" maxlength="200" placeholder="${h('set.invitePh')}" aria-label="${h('set.invitePh')}"><button class="btn">${h('set.invite')}</button></form><details><summary>${h('set.groups')}</summary><div id="sShare">…</div></details></section>` : `<section class="card"><p>${h('set.notOwner')}</p>${b.guest ? `<div class="acts"><button type="button" class="btn ghost" data-leave>${h('set.leave')}</button></div>` : ''}</section>`}
<section class="card"><h2>${h('set.connect')}</h2><p class="hint">${h('set.connectHint')}</p><ul id="sTokens" class="rows"></ul><form data-new="token"><input id="nToken" maxlength="60" placeholder="${h('set.newToken')}" aria-label="${h('set.newToken')}"><button class="btn">${h('set.connectDo')}</button></form></section>
<section class="card"><h2>${h('set.baskets')}</h2><ul class="rows">${S.session!.baskets.map(x => `<li><span class="grow">${esc(x.name)}</span>${x.id === b.id ? `<small>${h('set.open')}</small>` : `<button type="button" class="btn ghost" data-open="${esc(x.id)}">${h('set.openIt')}</button>`}</li>`).join('')}</ul><form data-new="basket"><input id="nBasket" maxlength="60" placeholder="${h('set.newBasket')}" aria-label="${h('set.newBasket')}"><button class="btn">${h('common.add')}</button></form>
${b.owner ? `<div class="acts"><button type="button" class="btn ghost" data-renamebasket>${h('set.rename')}</button><button type="button" class="btn ghost" data-dropbasket>${h('set.deleteBasket')}</button></div>` : ''}</section></div>`;
};
export function drawSettings(): void {
  if (!document.getElementById('sLists')) return;
  const row = (kind: 'list' | 'store', x: { id: string; name: string }, art = ''): string =>
    `<li data-key="${esc(x.id)}">${grip(tx('common.move', { name: x.name }))}${art}<span class="grow">${esc(x.name)}</span><button type="button" class="more" data-ren="${kind}" data-id="${esc(x.id)}" aria-label="${esc(`${tx('set.rename')} ${x.name}`)}">✎</button><button type="button" class="more" data-drop="${kind}" data-id="${esc(x.id)}" aria-label="${h('set.remove', { name: x.name })}">×</button></li>`;
  $('#sLists').innerHTML = S.lists()
    .map(l => row('list', l))
    .join('');
  $('#sStores').innerHTML = S.stores()
    .map(s => row('store', s, shop(s.glyph ?? 'bag', s.color ?? COLORS[s.glyph ?? 'bag'])))
    .join('');
}
for (const kind of ['list', 'store'] as const) onSort(kind + 's', keys => S.change(keys.map((id, pos) => ({ kind, id, set: { pos } }))));

const failed = (e: unknown): void => toast((e as Error).message, undefined, true);
async function drawTokens(): Promise<void> {
  const ts = await api<TokenView[]>('GET', `/baskets/${S.basket()!.id}/tokens`);
  const el = document.getElementById('sTokens');
  if (el)
    el.innerHTML = ts
      .map(
        t =>
          `<li><span class="grow">${esc(t.name)}<small>${t.used ? h('set.used', { date: new Date(t.used) }) : h('set.neverUsed')}</small></span><button type="button" class="btn ghost" data-revoke="${esc(t.id)}">${h('set.revoke')}</button></li>`,
      )
      .join('');
}
async function drawShares(): Promise<void> {
  const id = S.basket()!.id;
  const [groups, chosen] = await Promise.all([
    api<ShareGroup[]>('GET', '/share-options'),
    api<ShareTarget[]>('GET', `/baskets/${id}/shares`),
  ]);
  const el = document.getElementById('sShare');
  if (!el) return;
  const on = new Set(chosen.map(c => c.id));
  const box = (kind: string, x: { id: string; name: string }, label = x.name): string =>
    `<label class="chk"><input type="checkbox" data-share="${kind}" value="${esc(x.id)}"${on.has(x.id) ? ' checked' : ''}>${esc(label)}</label>`;
  el.innerHTML = groups.length
    ? groups
        .map(
          g =>
            `<fieldset><legend>${esc(g.name)}</legend>${box('group', g, tx('set.wholeGroup'))}${g.families.map(f => box('family', f)).join('')}${g.people.map(p => box('member', p)).join('')}</fieldset>`,
        )
        .join('')
    : `<p>${h('set.noGroup')}</p>`;
}
async function drawInvited(): Promise<void> {
  const people = await api<InvitedView[]>('GET', `/baskets/${S.basket()!.id}/invites`);
  const el = document.getElementById('sInvited');
  if (el)
    el.innerHTML = people
      .map(
        p =>
          `<li><span class="grow">${esc(p.email)}<small>${h(p.accepted ? 'set.inviteAccepted' : 'set.inviteWaiting')}</small></span><button type="button" class="more" data-uninvite="${esc(p.email)}" data-accepted="${p.accepted ? 1 : ''}" aria-label="${h('set.remove', { name: p.email })}">×</button></li>`,
      )
      .join('');
}
async function newToken(name: string): Promise<void> {
  const { token } = await api<{ token: string }>('POST', `/baskets/${S.basket()!.id}/tokens`, { name });
  const yaml = `rest_command:
  panier_add:
    url: ${location.origin}/api/v1/items
    method: post
    content_type: application/json
    headers:
      authorization: !secret panier_token
    payload: '{"text": {{ text | tojson }}, "source": "Home Assistant"}'`;
  dialog(`<h2>${h('token.title', { name })}</h2><p>${h('token.once')}</p><label>${h('token.token')}<input readonly id="tok" value="Bearer ${esc(token)}"></label><button type="button" class="btn" data-copy="#tok">${h('token.copy')}</button>
<details><summary>Home Assistant</summary><p>${h('token.ha')}</p><pre id="yaml">${esc(yaml)}</pre><button type="button" class="btn ghost" data-copy="#yaml">${h('token.copy')}</button></details>
<details><summary>Siri</summary><p>${h('token.siri', { url: `${location.origin}/api/v1/items` })}</p></details><div class="acts"><button type="button" class="btn ghost" data-close>${h('common.close')}</button></div>`).addEventListener(
    'click',
    e => {
      const at = (e.target as Element).closest<HTMLElement>('[data-copy]')?.dataset.copy;
      if (!at) return;
      const x = $(at);
      navigator.clipboard.writeText(x instanceof HTMLInputElement ? x.value : x.textContent!).then(
        () => toast(tx('token.copied')),
        () => {},
      );
    },
  );
  await drawTokens();
}
/** Asks for a name; null when given up. */
const askName = (title: string, was: string): Promise<string | null> =>
  new Promise(done => {
    const d = dialog(
      `<form method="dialog"><label>${esc(title)}<input id="aName" maxlength="60" required value="${esc(was)}"></label><div class="acts"><button type="button" class="btn ghost" data-close>${h('common.cancel')}</button><button class="btn">${h('common.save')}</button></div></form>`,
    );
    let name: string | null = null;
    $('form', d).addEventListener('submit', () => {
      name = $<HTMLInputElement>('#aName', d).value.trim() || null;
    });
    d.addEventListener('close', () => done(name));
  });

/** Draws the page's parts that come from the server, and handles its forms. `redraw` draws the whole page again. */
export function bindSettings(redraw: () => void): void {
  drawTokens().catch(failed);
  if (S.basket()!.owner) {
    drawInvited().catch(failed);
    drawShares().catch(failed);
  }
  const el = $('.set');
  el.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target as HTMLFormElement,
      input = $<HTMLInputElement>('input', f),
      name = input.value.trim();
    if (!name) return;
    if (f.dataset.new === 'invite') {
      const b = $<HTMLButtonElement>('button', f);
      b.disabled = true;
      api('POST', `/baskets/${S.basket()!.id}/invites`, { email: name })
        .then(() => {
          input.value = '';
          toast(tx('set.invited', { email: name }));
          return drawInvited();
        })
        .catch(failed)
        .finally(() => {
          b.disabled = false;
        });
      return;
    }
    input.value = '';
    if (f.dataset.new === 'list') S.change([{ kind: 'list', id: uid(), set: { name, pos: S.lists().length } }]);
    else if (f.dataset.new === 'store') S.change([newStore(name, $<HTMLSelectElement>('#nGlyph').value as Glyph, S.stores().length)]);
    else if (f.dataset.new === 'token') newToken(name).catch(failed);
    else
      createBasket(name).then(() => {
        location.hash = '';
      }, failed);
  });
  el.addEventListener('change', e => {
    if (!(e.target as HTMLElement).dataset.share) return;
    const shares = [...el.querySelectorAll<HTMLInputElement>('[data-share]:checked')].map(x => ({ kind: x.dataset.share, id: x.value }));
    api<Ok>('PUT', `/baskets/${S.basket()!.id}/shares`, { shares }).then(
      () => toast(tx('common.saved')),
      err => {
        failed(err);
        drawShares().catch(failed);
      },
    );
  });
  el.addEventListener('click', e => {
    const d = (e.target as Element).closest<HTMLElement>('button')?.dataset;
    if (d) void click(d, redraw).catch(failed);
  });
}
async function click(d: DOMStringMap, redraw: () => void): Promise<void> {
  const b = S.basket()!;
  if (d.ren) {
    const kind = d.ren as 'list' | 'store',
      was = (kind === 'list' ? S.lists() : S.stores()).find(x => x.id === d.id)?.name ?? '';
    const name = await askName(tx('set.newName'), was);
    if (name && name !== was) S.change([{ kind, id: d.id!, set: { name } }]);
  } else if (d.drop === 'list') {
    if (S.lists().length < 2) return toast(tx('set.lastList'), undefined, true);
    const its = S.items().filter(i => i.list === d.id);
    const undo = S.change([
      { kind: 'list', id: d.id!, set: { gone: 1 } },
      ...its.slice(0, 199).map((i): Change => ({ kind: 'item', id: i.id, set: { gone: 1 } })),
    ]);
    toast(tx('set.listGone', { n: its.length }), undo);
  } else if (d.drop === 'store') toast(tx('set.storeGone'), S.change([{ kind: 'store', id: d.id!, set: { gone: 1 } }]));
  else if (d.revoke) {
    await api('DELETE', `/baskets/${b.id}/tokens/${d.revoke}`);
    await drawTokens();
  } else if (d.uninvite) {
    if (d.accepted && !(await confirmed(tx('set.uninviteSure', { email: d.uninvite }), tx('set.uninvite')))) return;
    await api('DELETE', `/baskets/${b.id}/invites/${encodeURIComponent(d.uninvite)}`);
    await drawInvited();
  } else if (d.leave !== undefined) {
    if (!(await confirmed(tx('set.leaveSure', { name: b.name }), tx('set.leave')))) return;
    await api('DELETE', `/invites/${b.id}`);
    await S.loadSession();
    await S.sync();
    location.hash = '';
    redraw();
  } else if (d.open) {
    S.openBasket(d.open);
    await S.sync();
    location.hash = '';
  } else if (d.renamebasket !== undefined) {
    const name = await askName(tx('set.newName'), b.name);
    if (!name || name === b.name) return;
    await api('PUT', `/baskets/${b.id}`, { name });
    b.name = name;
    redraw();
  } else if (d.dropbasket !== undefined && (await confirmed(tx('set.deleteSure', { name: b.name }), tx('set.deleteBasket')))) {
    await api('DELETE', `/baskets/${b.id}`);
    await S.loadSession();
    await S.sync();
    location.hash = '';
    redraw();
  }
}
