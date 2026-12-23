// DOM helpers and the message at the bottom of the page, with its « Undo ».
import { esc, h } from './lang.ts';
export { esc };
export const $ = <E extends Element = HTMLElement>(s: string, el: ParentNode = document): E => el.querySelector(s) as E;
export const app = $('#app');
export const uid = (): string =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

let timer: ReturnType<typeof setTimeout> | undefined;
export function toast(text: string, undo?: () => void, error = false): void {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(text)}</span>${undo ? `<button type="button">${h('common.undo')}</button>` : ''}`;
  el.className = 'toast on' + (error ? ' bad' : '');
  const close = (): void => {
    el.className = 'toast';
  };
  el.querySelector('button')?.addEventListener('click', () => {
    undo?.();
    close();
  });
  clearTimeout(timer);
  timer = setTimeout(close, undo ? 7000 : 4000);
}
/** A dialog drawn over the page; closed by its close button, Escape, or a click beside it. */
export function dialog(html: string): HTMLDialogElement {
  const d = document.createElement('dialog');
  d.innerHTML = html;
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', e => {
    if (e.target === d || (e.target as Element).closest('[data-close]')) d.close();
  });
  d.showModal();
  return d;
}
/** Asks before something that cannot be undone. */
export const confirmed = (text: string, yes: string): Promise<boolean> =>
  new Promise(done => {
    const d = dialog(
      `<p>${esc(text)}</p><div class="acts"><button type="button" class="btn ghost" data-close>${h('common.cancel')}</button><button type="button" class="btn" data-yes>${esc(yes)}</button></div>`,
    );
    let ok = false;
    $('[data-yes]', d).addEventListener('click', () => {
      ok = true;
      d.close();
    });
    d.addEventListener('close', () => done(ok));
  });
