// The frame of Panier's emails.
import { esc } from './util.ts';

export const frame = (app: string, inner: string): string =>
  `<div style="background:#fffdf5;padding:24px 12px;font-family:system-ui,sans-serif;color:#2b1b33"><div style="max-width:520px;margin:0 auto;background:#fff;border-radius:18px;overflow:hidden;border:1px solid #eadfc8"><div style="background:#ffd02e;padding:16px 22px;font-weight:700;font-size:24px">${esc(app)}</div><div style="padding:8px 22px 18px;font-size:16px;line-height:1.5">${inner}</div></div></div>`;
