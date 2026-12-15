import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getAll, put, remove, removeMany, uid, exportAll, importAll } from './db.js';
import { money, fmtDate, norm, currentPrices, offersFor, download } from './utils.js';

const TABS = [
  ['home', '🏠 Inicio'],
  ['products', '🛒 Productos'],
  ['sites', '🏪 Sitios'],
  ['list', '📝 Lista de compra'],
  ['backup', '💾 Respaldo'],
];

const RATE_KEY = 'rateInfo';
const RATE_URL = 'https://ve.dolarapi.com/v1/dolares/oficial';

// Tasa Bs/$: consulta la API al cargar; si falla usa la última tasa guardada
function useRate() {
  const [rate, setRate] = useState(() => {
    try { return { ...JSON.parse(localStorage.getItem(RATE_KEY)), live: false, loading: true }; } catch { return { loading: true }; }
  });
  useEffect(() => {
    fetch(RATE_URL)
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d) => {
        const value = Number(d.promedio ?? d.venta ?? d.compra);
        if (!(value > 0)) throw new Error();
        const info = { value, date: d.fechaActualizacion || new Date().toISOString() };
        localStorage.setItem(RATE_KEY, JSON.stringify(info));
        setRate({ ...info, live: true, loading: false });
      })
      .catch(() => setRate((r) => ({ ...r, live: false, loading: false })));
  }, []);
  return rate;
}

export default function App() {
  const rate = useRate();
  const [tab, setTab] = useState('home');
  const [sites, setSites] = useState([]);
  const [products, setProducts] = useState([]);
  const [prices, setPrices] = useState([]);
  const [ready, setReady] = useState(false);
  const [currentSiteId, setCurrentSiteId] = useState(localStorage.getItem('currentSiteId') || '');
  const [toast, setToast] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [siteModal, setSiteModal] = useState(false);

  const reload = useCallback(async () => {
    const [s, p, pr] = await Promise.all([getAll('sites'), getAll('products'), getAll('prices')]);
    setSites(s.sort((a, b) => a.name.localeCompare(b.name)));
    setProducts(p.sort((a, b) => a.name.localeCompare(b.name)));
    setPrices(pr);
    setReady(true);
  }, []);
  useEffect(() => { reload(); }, [reload]);

  useEffect(() => {
    if (currentSiteId) localStorage.setItem('currentSiteId', currentSiteId);
    else localStorage.removeItem('currentSiteId');
  }, [currentSiteId]);
  useEffect(() => {
    if (ready && currentSiteId && !sites.some((s) => s.id === currentSiteId)) setCurrentSiteId('');
  }, [ready, sites, currentSiteId]);

  const notify = (m) => { setToast(m); setTimeout(() => setToast(''), 2500); };
  const current = useMemo(() => currentPrices(prices), [prices]);
  const ctx = { rate, openSiteModal: () => setSiteModal(true), sites, products, prices, current, reload, notify, currentSiteId, setCurrentSiteId };

  if (!ready) return <div className="loading">Cargando…</div>;
  return (
    <div className="app">
      <header className="topbar">
        <button className={'burger' + (menuOpen ? ' open' : '')} aria-label="Menú" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
          <span /><span /><span />
        </button>
        <h1>{TABS.find(([k]) => k === tab)[1]}</h1>
        <button className="site-chip" onClick={() => setSiteModal(true)} title="Cambiar sitio de compra">
          <small>📍 Establecimiento seleccionado</small><span>{sites.find((s) => s.id === currentSiteId)?.name || 'Elegir sitio'}</span>
        </button>
      </header>
      {menuOpen && <div className="backdrop" onClick={() => setMenuOpen(false)} />}
      <nav className={'menu' + (menuOpen ? ' show' : '')}>
        <div className="menu-title">💰 Comparador de Precios</div>
        {TABS.map(([k, label]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => { setTab(k); setMenuOpen(false); }}>{label}</button>
        ))}
      </nav>
      {siteModal && <SiteModal {...ctx} onClose={() => setSiteModal(false)} />}
      <main>
        {tab === 'home' && <Home {...ctx} />}
        {tab === 'products' && <Products {...ctx} />}
        {tab === 'sites' && <Sites {...ctx} />}
        {tab === 'list' && <ShoppingList {...ctx} />}
        {tab === 'backup' && <Backup {...ctx} />}
      </main>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

/* ---------- Inicio: registro rápido ---------- */
function SiteModal({ sites, reload, currentSiteId, setCurrentSiteId, onClose }) {
  const [newSite, setNewSite] = useState('');
  const pick = (id) => { setCurrentSiteId(id); onClose(); };
  const create = async (e) => {
    e.preventDefault();
    if (!newSite.trim()) return;
    const existing = sites.find((s) => norm(s.name) === norm(newSite));
    const s = existing || { id: uid(), name: newSite.trim() };
    if (!existing) { await put('sites', s); await reload(); }
    pick(s.id);
  };
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>📍 ¿Dónde estás comprando?</h2>
        <p className="muted small">Los precios que registres se guardarán en este sitio.</p>
        <ul className="plain site-pick">
          {sites.length === 0 && <li className="muted">Aún no hay sitios, crea el primero.</li>}
          {sites.map((s) => (
            <li key={s.id}>
              <button className={'pick' + (s.id === currentSiteId ? ' sel' : '')} onClick={() => pick(s.id)}>
                🏪 {s.name} {s.id === currentSiteId && '✓'}
              </button>
            </li>
          ))}
        </ul>
        <form className="row" onSubmit={create}>
          <input placeholder="Crear sitio nuevo" value={newSite} onChange={(e) => setNewSite(e.target.value)} />
          <button className="primary">Crear y usar</button>
        </form>
        <div className="row">
          {currentSiteId && <button className="secondary" onClick={() => pick('')}>Quitar selección</button>}
          <button className="secondary" onClick={onClose}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}

function Home({ sites, products, current, reload, notify, currentSiteId, rate }) {
  const [currency, setCurrency] = useState('USD');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [unit, setUnit] = useState('');
  const [newSite, setNewSite] = useState('');
  const [recent, setRecent] = useState([]);

  const match = products.find((p) => norm(p.name) === norm(name));
  const site = sites.find((s) => s.id === currentSiteId);
  const prev = match && site ? current[match.id + '|' + site.id] : null;

  const save = async (e) => {
    e.preventDefault();
    const value = parseFloat(price.replace(',', '.'));
    if (!site) return notify('Selecciona primero el sitio donde estás');
    if (!name.trim() || !(value >= 0)) return notify('Escribe el producto y un precio válido');
    if (currency === 'VES' && !(rate.value > 0)) return notify('No hay tasa disponible para convertir Bs');
    const usd = currency === 'VES' ? Math.round((value / rate.value) * 10000) / 10000 : value;
    let prod = match;
    if (!prod) {
      prod = { id: uid(), name: name.trim(), unit: unit.trim() };
      await put('products', prod);
    } else if (unit.trim() && unit.trim() !== prod.unit) {
      prod = { ...prod, unit: unit.trim() };
      await put('products', prod);
    }
    await put('prices', { id: uid(), productId: prod.id, siteId: site.id, price: usd, date: new Date().toISOString() });
    setRecent([{ name: prod.name, price: usd, site: site.name, isNew: !match }, ...recent].slice(0, 8));
    setName(''); setPrice(''); setUnit('');
    await reload();
    notify(match ? 'Precio actualizado' : 'Producto agregado');
    document.getElementById('f-name')?.focus();
  };

  return (
    <>
      <section className="card">
        <h2>➕ Agregar o actualizar producto</h2>
        <form onSubmit={save} className="row wrap">
          <div className="field grow">
            <label>Producto</label>
            <input id="f-name" list="prod-list" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Leche 1L" autoComplete="off" />
            <datalist id="prod-list">{products.map((p) => <option key={p.id} value={p.name} />)}</datalist>
          </div>
          <div className="field">
            <label>Unidad / presentación</label>
            <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder={match?.unit || 'Ej: 1 L'} />
          </div>
          <div className="field">
            <label>Precio</label>
            <div className="price-line">
            <div className="toggle" role="group" aria-label="Moneda">
              <button type="button" className={currency === 'USD' ? 'on' : ''} onClick={() => setCurrency('USD')}>$</button>
              <button type="button" className={currency === 'VES' ? 'on' : ''} onClick={() => setCurrency('VES')}>Bs</button>
            </div>
            <input type="number" step="0.01" min="0" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder={currency === 'VES' ? '0.00 Bs' : '0.00 $'} />
            </div>
          </div>
          <button type="submit" className="primary">{match ? 'Actualizar precio' : 'Agregar producto'}</button>
        </form>
        {currency === 'VES' && (
          <p className="hint">
            {rate.value > 0
              ? <>Tasa: <strong>{rate.value.toFixed(2)} Bs/$</strong> · {rate.live ? 'actualizada hoy' : `última registrada (${fmtDate(rate.date)})`}{price && parseFloat(price) >= 0 ? <> · se guardará como <strong>{money(parseFloat(price.replace(',', '.')) / rate.value)}</strong></> : null}</>
              : rate.loading ? 'Consultando tasa…' : 'No se pudo obtener la tasa y no hay una guardada. Usa $.'}
          </p>
        )}
        {name.trim() && (
          <p className="hint">
            {match ? `Producto existente.${prev ? ` Último precio en ${site.name}: ${money(prev.price)} (${fmtDate(prev.date)})` : ''}` : 'Producto nuevo: se creará al guardar.'}
          </p>
        )}
      </section>

      {recent.length > 0 && (
        <section className="card">
          <h2>Registrados en esta sesión</h2>
          <ul className="plain">
            {recent.map((r, i) => (
              <li key={i}><span>{r.isNew ? '🆕' : '🔄'} {r.name}</span><span className="muted">{r.site}</span><strong>{money(r.price)}</strong></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/* ---------- Productos ---------- */
function Products({ sites, products, prices, current, reload, notify }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const siteName = (id) => sites.find((s) => s.id === id)?.name || '(eliminado)';
  const filtered = products.filter((p) => norm(p.name).includes(norm(q)));

  return (
    <section className="card">
      <h2>Productos y comparación</h2>
      <input className="search" placeholder="🔍 Buscar producto…" value={q} onChange={(e) => setQ(e.target.value)} />
      {filtered.length === 0 && <p className="muted">No hay productos. Agrégalos desde Inicio.</p>}
      {filtered.map((p) => {
        const offers = offersFor(p.id, current);
        const best = offers[0];
        return (
          <div key={p.id} className="product">
            <div className="product-head" onClick={() => setOpen(open === p.id ? null : p.id)}>
              <div>
                <strong>{p.name}</strong> {p.unit && <span className="muted">· {p.unit}</span>}
                <div className="muted small">{offers.length} sitio(s)</div>
              </div>
              <div className="best">{best ? <><span className="badge good">Más barato: {siteName(best.siteId)}</span> <strong>{money(best.price)}</strong></> : <span className="muted">Sin precios</span>}</div>
            </div>
            {open === p.id && (
              <ProductDetail product={p} sites={sites} offers={offers} history={prices.filter((x) => x.productId === p.id)}
                siteName={siteName} reload={reload} notify={notify} />
            )}
          </div>
        );
      })}
    </section>
  );
}

function ProductDetail({ product, sites, offers, history, siteName, reload, notify }) {
  const [name, setName] = useState(product.name);
  const [unit, setUnit] = useState(product.unit || '');
  const [siteId, setSiteId] = useState(sites[0]?.id || '');
  const [price, setPrice] = useState('');
  const [showHist, setShowHist] = useState(false);

  const saveInfo = async () => {
    if (!name.trim()) return;
    await put('products', { ...product, name: name.trim(), unit: unit.trim() });
    await reload(); notify('Producto guardado');
  };
  const addPrice = async () => {
    const v = parseFloat(price.replace(',', '.'));
    if (!siteId || !(v >= 0)) return notify('Elige sitio y precio válido');
    await put('prices', { id: uid(), productId: product.id, siteId, price: v, date: new Date().toISOString() });
    setPrice(''); await reload(); notify('Precio actualizado');
  };
  const del = async () => {
    if (!confirm(`¿Eliminar "${product.name}" y todo su historial?`)) return;
    await removeMany('prices', history.map((h) => h.id));
    await remove('products', product.id);
    await reload();
  };
  const sortedHist = [...history].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="detail">
      <table>
        <thead><tr><th>Sitio</th><th>Precio actual</th><th>Actualizado</th><th>Dif. vs. mejor</th></tr></thead>
        <tbody>
          {offers.map((o, i) => (
            <tr key={o.id} className={i === 0 ? 'best-row' : ''}>
              <td>{siteName(o.siteId)}{i === 0 && ' ⭐'}</td>
              <td>{money(o.price)}</td>
              <td>{fmtDate(o.date)}</td>
              <td>{i === 0 ? '—' : `+${money(o.price - offers[0].price)} (+${Math.round(((o.price - offers[0].price) / offers[0].price) * 100) || 0}%)`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row wrap">
        <select value={siteId} onChange={(e) => setSiteId(e.target.value)}>
          {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <input type="number" step="0.01" min="0" placeholder="Nuevo precio" value={price} onChange={(e) => setPrice(e.target.value)} />
        <button className="primary" onClick={addPrice}>Actualizar precio</button>
      </div>
      <div className="row wrap">
        <input value={name} onChange={(e) => setName(e.target.value)} />
        <input value={unit} placeholder="Unidad" onChange={(e) => setUnit(e.target.value)} />
        <button className="secondary" onClick={saveInfo}>Guardar datos</button>
        <button className="danger" onClick={del}>Eliminar</button>
      </div>
      <button className="link" onClick={() => setShowHist(!showHist)}>{showHist ? 'Ocultar' : 'Ver'} historial de precios ({history.length})</button>
      {showHist && (
        <>
          <PriceChart history={history} sites={sites} />
          <table>
            <thead><tr><th>Fecha</th><th>Sitio</th><th>Precio</th><th></th></tr></thead>
            <tbody>
              {sortedHist.map((h) => (
                <tr key={h.id}>
                  <td>{fmtDate(h.date)}</td><td>{siteName(h.siteId)}</td><td>{money(h.price)}</td>
                  <td><button className="link" onClick={async () => { await remove('prices', h.id); reload(); }}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

const COLORS = ['#4f9d8f', '#e8985e', '#6f8fd8', '#c9739b', '#8fb85a', '#a58bd6'];
function PriceChart({ history, sites }) {
  if (history.length < 2) return null;
  const W = 560, H = 160, pad = 28;
  const ts = history.map((h) => +new Date(h.date));
  const minT = Math.min(...ts), maxT = Math.max(...ts) || 1;
  const maxP = Math.max(...history.map((h) => h.price)), minP = Math.min(...history.map((h) => h.price));
  const x = (t) => pad + (maxT === minT ? (W - 2 * pad) / 2 : ((t - minT) / (maxT - minT)) * (W - 2 * pad));
  const y = (p) => H - pad - (maxP === minP ? (H - 2 * pad) / 2 : ((p - minP) / (maxP - minP)) * (H - 2 * pad));
  const ids = [...new Set(history.map((h) => h.siteId))];
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`}>
        <text x="2" y={y(maxP) + 4} fontSize="10" fill="#7a8a99">{money(maxP)}</text>
        <text x="2" y={y(minP) + 4} fontSize="10" fill="#7a8a99">{money(minP)}</text>
        {ids.map((id, i) => {
          const pts = history.filter((h) => h.siteId === id).sort((a, b) => a.date.localeCompare(b.date));
          return (
            <g key={id} stroke={COLORS[i % COLORS.length]} fill={COLORS[i % COLORS.length]}>
              <polyline fill="none" strokeWidth="2" points={pts.map((p) => `${x(+new Date(p.date))},${y(p.price)}`).join(' ')} />
              {pts.map((p) => <circle key={p.id} cx={x(+new Date(p.date))} cy={y(p.price)} r="3.5" stroke="none" />)}
            </g>
          );
        })}
      </svg>
      <div className="legend">
        {ids.map((id, i) => <span key={id}><i style={{ background: COLORS[i % COLORS.length] }} />{sites.find((s) => s.id === id)?.name || '(eliminado)'}</span>)}
      </div>
    </div>
  );
}

/* ---------- Sitios ---------- */
function Sites({ sites, prices, reload, notify, currentSiteId, setCurrentSiteId }) {
  const [name, setName] = useState('');
  const [edit, setEdit] = useState(null);

  const add = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (sites.some((s) => norm(s.name) === norm(name))) return notify('Ese sitio ya existe');
    await put('sites', { id: uid(), name: name.trim() });
    setName(''); reload();
  };
  const rename = async (s) => {
    if (edit.name.trim()) await put('sites', { ...s, name: edit.name.trim() });
    setEdit(null); reload();
  };
  const del = async (s) => {
    const own = prices.filter((p) => p.siteId === s.id);
    if (!confirm(`¿Eliminar "${s.name}" y sus ${own.length} precios registrados?`)) return;
    await removeMany('prices', own.map((p) => p.id));
    await remove('sites', s.id);
    reload();
  };

  return (
    <section className="card">
      <h2>Sitios de compra</h2>
      <form className="row" onSubmit={add}>
        <input placeholder="Nombre del sitio (ej: Supermercado Central)" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="primary">Agregar</button>
      </form>
      {sites.length === 0 && <p className="muted">Aún no hay sitios.</p>}
      <ul className="plain">
        {sites.map((s) => (
          <li key={s.id}>
            {edit?.id === s.id ? (
              <>
                <input value={edit.name} onChange={(e) => setEdit({ id: s.id, name: e.target.value })} />
                <button className="secondary" onClick={() => rename(s)}>Guardar</button>
              </>
            ) : (
              <>
                <span>🏪 {s.name} {currentSiteId === s.id && <span className="badge">activo</span>}</span>
                <span className="muted small">{prices.filter((p) => p.siteId === s.id).length} registros</span>
                <span>
                  <button className="link" onClick={() => setCurrentSiteId(s.id)}>Usar</button>
                  <button className="link" onClick={() => setEdit({ id: s.id, name: s.name })}>Renombrar</button>
                  <button className="link red" onClick={() => del(s)}>Eliminar</button>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- Lista de compra ---------- */
function ShoppingList({ sites, products, current }) {
  const [selected, setSelected] = useState({});
  const [qty, setQty] = useState({});
  const [checked, setChecked] = useState({});
  const [result, setResult] = useState(null);

  const withPrice = products.filter((p) => offersFor(p.id, current).length > 0);
  const toggle = (id) => setSelected({ ...selected, [id]: !selected[id] });

  const generate = () => {
    const groups = {};
    let total = 0;
    products.filter((p) => selected[p.id]).forEach((p) => {
      const best = offersFor(p.id, current)[0];
      if (!best) return;
      const n = Math.max(1, parseInt(qty[p.id]) || 1);
      (groups[best.siteId] ||= []).push({ product: p, price: best.price, n });
      total += best.price * n;
    });
    setResult({ groups, total });
    setChecked({});
  };

  const text = () => result && Object.entries(result.groups).map(([sid, items]) =>
    `${sites.find((s) => s.id === sid)?.name}\n` + items.map((i) => `- ${i.n}x ${i.product.name} (${money(i.price)})`).join('\n')).join('\n\n');

  return (
    <>
      <section className="card">
        <h2>Crear lista de compra</h2>
        <p className="muted">Selecciona los productos; cada uno se asignará al sitio donde está más económico.</p>
        {withPrice.length === 0 && <p className="muted">Necesitas productos con precios registrados.</p>}
        <div className="row">
          <button className="link" onClick={() => setSelected(Object.fromEntries(withPrice.map((p) => [p.id, true])))}>Seleccionar todos</button>
          <button className="link" onClick={() => setSelected({})}>Ninguno</button>
        </div>
        <ul className="plain">
          {withPrice.map((p) => {
            const best = offersFor(p.id, current)[0];
            return (
              <li key={p.id}>
                <label className="check"><input type="checkbox" checked={!!selected[p.id]} onChange={() => toggle(p.id)} /> {p.name} <span className="muted">{p.unit}</span></label>
                <span className="muted small">{sites.find((s) => s.id === best.siteId)?.name} · {money(best.price)}</span>
                <input className="qty" type="number" min="1" value={qty[p.id] || 1} onChange={(e) => setQty({ ...qty, [p.id]: e.target.value })} />
              </li>
            );
          })}
        </ul>
        <button className="primary" disabled={!Object.values(selected).some(Boolean)} onClick={generate}>Generar lista</button>
      </section>

      {result && (
        <section className="card">
          <h2>Tu lista por sitio</h2>
          {Object.entries(result.groups).map(([sid, items]) => {
            const sub = items.reduce((a, i) => a + i.price * i.n, 0);
            return (
              <div key={sid} className="group">
                <h3>🏪 {sites.find((s) => s.id === sid)?.name} <span className="muted">· {money(sub)}</span></h3>
                <ul className="plain">
                  {items.map((i) => (
                    <li key={i.product.id} className={checked[i.product.id] ? 'done' : ''}>
                      <label className="check"><input type="checkbox" checked={!!checked[i.product.id]} onChange={() => setChecked({ ...checked, [i.product.id]: !checked[i.product.id] })} /> {i.n} × {i.product.name}</label>
                      <strong>{money(i.price * i.n)}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          <div className="total">Total estimado: {money(result.total)}</div>
          <div className="row">
            <button className="secondary" onClick={() => navigator.clipboard?.writeText(text())}>Copiar texto</button>
            <button className="secondary" onClick={() => window.print()}>Imprimir</button>
          </div>
        </section>
      )}
    </>
  );
}

/* ---------- Respaldo ---------- */
function Backup({ reload, notify }) {
  const [mode, setMode] = useState('replace');
  const doExport = async () => {
    const data = await exportAll();
    download(`respaldo-precios-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2));
    notify('Respaldo exportado');
  };
  const doImport = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (mode === 'replace' && !confirm('Esto reemplazará todos tus datos actuales. ¿Continuar?')) return;
      await importAll(data, mode);
      await reload();
      notify('Respaldo importado');
    } catch (err) {
      notify(err.message || 'No se pudo importar');
    }
  };
  return (
    <section className="card">
      <h2>Respaldo de datos</h2>
      <p className="muted">Tus datos se guardan en este navegador (IndexedDB). Exporta copias periódicas para no perderlos.</p>
      <div className="row"><button className="primary" onClick={doExport}>⬇️ Exportar respaldo</button></div>
      <hr />
      <h3>Importar</h3>
      <div className="row">
        <label className="check"><input type="radio" checked={mode === 'replace'} onChange={() => setMode('replace')} /> Reemplazar todo</label>
        <label className="check"><input type="radio" checked={mode === 'merge'} onChange={() => setMode('merge')} /> Combinar con los datos actuales</label>
      </div>
      <input type="file" accept="application/json,.json" onChange={doImport} />
    </section>
  );
}
