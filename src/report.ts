import { formatDate, formatMoney, priceAge, variantList } from './api';
import { entryValue } from './portfolio';
import { OwnedEntry, SealedEntry } from './types';

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

export type ReportOptions = { owned: OwnedEntry[]; sealed: SealedEntry[]; owner?: string; now?: Date };

/**
 * A printable list of everything you own with its value, for an insurer or your own records.
 * No card images (they belong to the rights holders). Values are estimates and say where each one came from.
 */
export function buildReportHtml(o: ReportOptions): string {
  const now = o.now ?? new Date();
  let cardsTotal = 0;
  let unpriced = 0;
  const rows = [...o.owned]
    .sort((a, b) => a.card.set.name.localeCompare(b.card.set.name) || a.card.name.localeCompare(b.card.name))
    .map((e) => {
      const v = entryValue(e);
      const each = v.perCopy;
      const total = each == null ? null : each * e.qty;
      if (total == null) unpriced += 1;
      else cardsTotal += total;
      const what = e.graded ? `${e.company ?? ''} ${e.grade ?? ''}`.trim() : e.condition ?? 'Raw';
      const printing = e.variant ? variantList(e.card).find((x) => x.key === e.variant)?.label ?? e.variant : '';
      const basis =
        v.basis === 'declared'
          ? "Owner's own value"
          : v.basis === 'market'
          ? `TCGplayer market${v.factor < 1 ? ` × ${Math.round(v.factor * 100)}% (condition estimate)` : ''}${e.card.tcgplayer?.updatedAt ? `, ${formatDate(e.card.tcgplayer.updatedAt)}` : ''}${priceAge(e.card.tcgplayer?.updatedAt).stale ? ' (old)' : ''}`
          : 'No price found';
      return `<tr><td>${esc(e.card.name)}${printing ? `<br><small>${esc(printing)}</small>` : ''}</td><td>${esc(e.card.set.name)}</td><td>${esc(e.card.number)}</td><td>${esc(what)}</td><td class="r">${e.qty}</td><td class="r">${each == null ? '—' : esc(formatMoney(each))}</td><td class="r">${total == null ? '—' : esc(formatMoney(total))}</td><td><small>${esc(basis)}</small></td></tr>`;
    })
    .join('');
  let sealedTotal = 0;
  const sealedRows = o.sealed
    .map((s) => {
      const total = s.market == null ? null : s.market * s.qty;
      if (total != null) sealedTotal += total;
      else unpriced += 1;
      return `<tr><td>${esc(s.name)}</td><td>${esc(s.setName ?? '')}</td><td class="r">${s.qty}</td><td class="r">${s.market == null ? '—' : esc(formatMoney(s.market))}</td><td class="r">${total == null ? '—' : esc(formatMoney(total))}</td><td><small>${s.updatedAt ? esc(formatDate(s.updatedAt)) : 'Owner-entered or stored price'}</small></td></tr>`;
    })
    .join('');
  const date = now.toISOString().slice(0, 10);
  return `<!doctype html><html><head><meta charset="utf-8"><title>Collection value report ${date}</title>
<style>
body{font-family:-apple-system,Segoe UI,Arial,sans-serif;color:#111;margin:32px;font-size:13px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:16px;margin:26px 0 8px}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ddd;padding:6px 8px;text-align:left;vertical-align:top}
th{background:#f3f3f3;font-size:12px}.r{text-align:right;white-space:nowrap}small{color:#555}
.tot{font-size:15px;font-weight:700;margin-top:14px}.note{margin-top:22px;color:#444;line-height:1.5;border-top:1px solid #ccc;padding-top:10px}
@media print{body{margin:14mm}tr{page-break-inside:avoid}}
</style></head><body>
<h1>Collection value report</h1>
<div>${o.owner ? `Owner: ${esc(o.owner)}<br>` : ''}Prepared ${esc(date)} with PokéAsset</div>
<h2>Cards (${o.owned.reduce((n, e) => n + e.qty, 0)} copies)</h2>
<table><thead><tr><th>Card</th><th>Set</th><th>No.</th><th>Condition / grade</th><th class="r">Qty</th><th class="r">Each</th><th class="r">Total</th><th>Value source</th></tr></thead><tbody>${rows || '<tr><td colspan="8">No cards recorded.</td></tr>'}</tbody></table>
<div class="tot">Cards total: ${esc(formatMoney(cardsTotal))}</div>
${o.sealed.length ? `<h2>Sealed products</h2><table><thead><tr><th>Product</th><th>Set</th><th class="r">Qty</th><th class="r">Each</th><th class="r">Total</th><th>Price date</th></tr></thead><tbody>${sealedRows}</tbody></table><div class="tot">Sealed total: ${esc(formatMoney(sealedTotal))}</div>` : ''}
<div class="tot" style="font-size:17px">Estimated total: ${esc(formatMoney(cardsTotal + sealedTotal))}</div>
${unpriced ? `<div>${unpriced} item${unpriced === 1 ? ' has' : 's have'} no price and ${unpriced === 1 ? 'is' : 'are'} not counted.</div>` : ''}
<div class="note">These values are estimates from public market prices (TCGplayer market prices via pokemontcg.io) and from values the owner typed in. Condition adjustments are rules of thumb. This is not an appraisal or a guarantee of what an item would sell or be replaced for. Ask your insurer what documentation it requires; photos of the items and purchase receipts are usually needed as well. PokéAsset is not affiliated with Nintendo, Creatures, GAME FREAK, The Pokémon Company, PSA or TCGplayer.</div>
</body></html>`;
}

/** Opens the report so the person can print it or save it as a PDF. Returns false when there is no browser to do that in. */
export function openReport(html: string): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const w = window.open('', '_blank');
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
    setTimeout(() => {
      try {
        w.focus();
        w.print();
      } catch {
        // the person can still use the browser's own Print
      }
    }, 500);
    return true;
  }
  // pop-up blocked: download the report instead
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'collection-value-report.html';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}
