export const money = (n) =>
  n == null || isNaN(n) ? '—' : new Intl.NumberFormat('es', { style: 'currency', currency: 'USD' }).format(n);

export const fmtDate = (iso) =>
  new Date(iso).toLocaleDateString('es', { day: '2-digit', month: 'short', year: 'numeric' });

export const norm = (s) => s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Último precio vigente por producto+sitio
export function currentPrices(prices) {
  const map = {};
  for (const p of prices) {
    const k = p.productId + '|' + p.siteId;
    if (!map[k] || p.date > map[k].date) map[k] = p;
  }
  return map;
}

// Para un producto: lista de {siteId, price, date} ordenada de menor a mayor precio
export function offersFor(productId, current) {
  return Object.values(current)
    .filter((p) => p.productId === productId)
    .sort((a, b) => a.price - b.price);
}

export function download(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
