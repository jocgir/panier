// Entry point: (empty) the round · #store=<id> a store · #specials · #settings · #account · #signin
import { langOf } from 'descaps-common/i18n';
import { mountAccountPage } from 'descaps-common/ui/account';
import { appSwitcher, bindAppSwitchers } from 'descaps-common/ui/apps';
import { bindHeaderEnds, headerEnd } from 'descaps-common/ui/header-end';
import { startPwa } from 'descaps-common/ui/pwa';
import { mountSignIn, signOut } from 'descaps-common/ui/signin';
import { GLYPHS } from '../../shared/model.ts';
import { api } from './api.ts';
import { COLORS, LOGO, shop, street } from './art.ts';
import { $, app, confirmed, toast } from './dom.ts';
import { enableDrag } from './drag.ts';
import { bindFlyer, drawFlyer, flyerClick, flyerPage } from './flyer.ts';
import { inviteClick, invitesHtml } from './invites.ts';
import { h, lang, setLang, tx, useLang, type MessageKey } from './lang.ts';
import { bindSettings, createBasket, drawSettings, settingsPage } from './settings.ts';
import * as S from './store.ts';
import { bindAdd, drawStore, drawStreet, drawTour, tick, tourClick } from './tour.ts';

const place = (): URLSearchParams => new URLSearchParams(location.hash.slice(1));

function header(inner: string): string {
  const p = place(),
    s = S.session;
  const link = (hash: string, key: MessageKey, on: boolean): string =>
    `<a href="#${hash}"${on ? ' aria-current="page"' : ''}>${h(key)}</a>`;
  const nav =
    s?.signedIn && s.baskets.length
      ? link('', 'nav.round', !p.has('specials') && !p.has('settings') && !p.has('account')) +
        link('specials', 'nav.specials', p.has('specials')) +
        link('settings', 'nav.basket', p.has('settings'))
      : '';
  // Signed in, the language is on « My account ».
  const end = headerEnd({
    lang: lang(),
    account: s?.signedIn ? { image: s.image, email: s.email, account: { href: '#account', current: p.has('account') } } : null,
    picker: { label: tx('layout.language'), className: 'lang', langs: ['fr', 'en'] },
  });
  return `<header><div class="w"><nav>${appSwitcher('panier', { lang: lang(), logo: LOGO + h('layout.appName'), home: '#', className: 'brand' })}<span class="tabs">${nav}</span>${end}</nav>${inner}</div></header>`;
}
const streetHead = (): string =>
  header(`<div class="sum"><h1 id="title"></h1><p id="sub"></p></div>`).replace('</header>', '<div id="street"></div></header>');
/** The state of the network, when there is something to say. */
function status(): void {
  const el = document.getElementById('net');
  if (!el) return;
  const n = S.unsent();
  el.hidden = S.online;
  el.textContent = S.online ? '' : tx('sync.offline', { n });
}

/** The page drawn last: the same page only has its changing parts drawn again. */
let drawn = '';
function draw(): void {
  const p = place(),
    s = S.session;
  let page = p.has('store') ? 'store' : p.has('specials') ? 'specials' : p.has('settings') ? 'settings' : 'tour';
  if (!s?.signedIn) page = p.has('signin') ? 'signin' : 'welcome';
  else if (p.has('account')) page = 'account';
  else if (!s.baskets.length) page = 'first';
  const id = [page, s?.id, S.basket()?.id, lang()].join(' ');
  const fresh = id !== drawn;
  drawn = id;
  if (fresh) {
    document.title = tx('layout.appName');
    if (page === 'welcome') welcome();
    else if (page === 'signin') void signIn();
    else if (page === 'account') accountDrawn = account();
    else if (page === 'first') first();
    if (['welcome', 'signin', 'account', 'first'].includes(page)) return;
    const main = (html: string): string =>
      `${streetHead()}<main class="w"><p id="net" class="net" role="status" hidden></p>${invitesHtml()}${html}</main><footer>${h('layout.footer')}</footer>`;
    if (page === 'specials') {
      app.innerHTML = main(flyerPage());
      bindFlyer();
    } else if (page === 'settings') {
      app.innerHTML = main(settingsPage());
      bindSettings(redraw);
    } else {
      app.innerHTML = main(
        (page === 'tour'
          ? `<form id="add"><input id="q" list="known" autocomplete="off" maxlength="400" enterkeyhint="done" placeholder="${h('add.ph')}" aria-label="${h('add.label')}"><datalist id="known"></datalist><button class="btn">${h('common.add')}</button></form>`
          : '') + '<div id="plan"></div>',
      );
      if (page === 'tour') bindAdd();
    }
  }
  if (page === 'tour') drawTour();
  else if (page === 'store') drawStore(p.get('store')!);
  else if (page === 'specials') drawFlyer();
  else if (page === 'settings') {
    drawStreet();
    drawSettings();
  }
  status();
}

const demoStreet = (): string =>
  street(
    GLYPHS.slice(0, 5).map(g => `<div>${shop(g, COLORS[g])}</div>`),
    3,
  );
function welcome(): void {
  const off = !S.online || !S.session?.enabled;
  app.innerHTML = `${header(`<div class="sum hello"><h1>${h('home.title')}</h1><p>${h('home.text')}</p>${off ? `<p>${h(S.online ? 'home.noLogin' : 'home.offline')}</p>` : `<a class="btn" href="#signin">${h('home.start')}</a>`}</div>`).replace('</header>', `<div id="street">${demoStreet()}</div></header>`)}
<main class="w"><div class="cols three">${(['one', 'two', 'three'] as const).map(k => `<section><h2>${h(`home.${k}`)}</h2><p>${h(`home.${k}Text`)}</p></section>`).join('')}</div></main><footer>${h('layout.footer')}</footer>`;
}
const CLASSES = { button: 'btn', secondary: 'btn ghost', small: 'btn ghost', label: 'f', hint: 'hint', error: 'err', notice: 'notice' };
const request = <T>(method: string, url: string, body?: unknown): Promise<T> => api<T>(method, url.replace(/^\/api/, ''), body);
const notify = (text: string, error?: boolean): void => toast(text, undefined, error);
/** « My account » is drawn after a call: the language menu waits for it, to give the focus back. */
let accountDrawn: Promise<void> = Promise.resolve();
/** « My account », the same in every app (descaps-common): among others, the picture used in Panier, and the language. */
async function account(): Promise<void> {
  app.innerHTML = `${header('')}<main class="w narrow"><div id="account"></div></main><footer>${h('layout.footer')}</footer>`;
  let first = true;
  try {
    await mountAccountPage($('#account'), {
      api: '/api/account',
      lang: lang(),
      classes: { ...CLASSES, section: 'card' },
      request,
      notify,
      // The menu shows the picture and the address. The first call is only the page being drawn.
      onChange: () => {
        if (first) first = false;
        else void refreshHeader();
      },
      onSignedOut: () => {
        void signedOut();
      },
    });
  } catch (e) {
    toast((e as Error).message, undefined, true);
  }
}
async function refreshHeader(): Promise<void> {
  await S.loadSession();
  if (S.session?.signedIn && place().has('account')) $('header').outerHTML = header('');
}
async function signIn(): Promise<void> {
  app.innerHTML = `${header('')}<main class="w narrow"><div class="card auth" id="signinForm"></div></main>`;
  try {
    await mountSignIn($('#signinForm'), {
      api: '/api/auth',
      account: '/api/account', // where a passkey offered after a code is added
      lang: lang(),
      classes: CLASSES,
      request,
      notify,
      onSignedIn: () => {
        void enter();
      },
    });
  } catch (e) {
    toast((e as Error).message, undefined, true);
  }
}
async function enter(): Promise<void> {
  await S.loadSession();
  await S.sync();
  if (place().has('signin')) history.replaceState(null, '', location.pathname);
  drawn = '';
  draw();
}
function first(): void {
  app.innerHTML = `${header(`<div class="sum hello"><h1>${h('first.title')}</h1><p>${h('first.text')}</p><form id="firstForm"><input id="fName" maxlength="60" required value="${h('first.name')}" aria-label="${h('set.newBasket')}"><button class="btn">${h('first.create')}</button></form></div>`).replace('</header>', `<div id="street">${demoStreet()}</div></header>`)}<main class="w">${invitesHtml()}<p class="hint">${h('first.shared')}</p></main>`;
  $('#firstForm').addEventListener('submit', e => {
    e.preventDefault();
    const b = $<HTMLButtonElement>('#firstForm button');
    b.disabled = true;
    createBasket($<HTMLInputElement>('#fName').value).then(draw, err => {
      b.disabled = false;
      toast((err as Error).message, undefined, true);
    });
  });
}

function redraw(): void {
  drawn = '';
  draw();
}
app.addEventListener('click', e => {
  const t = e.target as Element;
  if (t.closest('[data-signout]')) {
    e.preventDefault();
    void leave();
    return;
  }
  if (inviteClick(t, redraw)) return;
  if (!tourClick(t)) flyerClick(t);
});
async function leave(): Promise<void> {
  const n = S.unsent();
  if (n && !(await confirmed(tx('sync.leave', { n }), tx('sync.leaveYes')))) return;
  try {
    await signOut('/api/auth');
  } catch (e) {
    toast((e as Error).message || tx('common.serverDown'), undefined, true);
    return;
  }
  await signedOut();
}
async function signedOut(): Promise<void> {
  S.forget();
  await S.loadSession();
  location.hash = '';
  draw();
}
app.addEventListener('change', e => {
  const t = e.target as HTMLInputElement;
  if (t.dataset?.tick) tick(t);
});
addEventListener('hashchange', () => {
  drawn = '';
  draw();
  scrollTo(0, 0);
});
bindAppSwitchers();
enableDrag();
bindHeaderEnds(l => {
  setLang(l);
  if (S.session?.signedIn) api('PUT', '/lang', { lang: langOf(l) }).catch(() => {});
  drawn = '';
  draw();
  pwa.setLang(l, tx('layout.appName'));
  return accountDrawn;
});
useLang(lang());
const pwa = startPwa({ lang: lang(), name: tx('layout.appName'), classes: { button: 'btn', secondary: 'btn ghost' } });
S.onChange(draw);
await S.loadSession();
draw();
await S.sync();
S.startSync();
