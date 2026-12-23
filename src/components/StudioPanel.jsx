import { useEffect, useMemo, useState } from 'react';
import { fetchProducts, setProductStudio } from '../lib/api';
import studio from '../data/studioTemplates.json';

// Admin > Build Your Fit. Decides which products appear on the store's Build Your Fit page and which 3D garment
// shape each one is dressed on.
//   Automatic  - the studio recognises the product by its name / category / tags (e.g. "Denim Jeans" -> pants).
//   Added      - you forced it in and chose its garment type.
//   Removed    - you kept it out, even though it would match automatically.
// (Not to be confused with "Fits" = the Curated For You bundles on the home page.)

const TEMPLATES = studio.templates;
const SLOT_LABEL = { top: 'Tops', bottom: 'Bottoms', outer: 'Jackets' };
const tplById = (id) => TEMPLATES.find((t) => t.id === id) || null;

const haystack = (p) => [...(p.category || []), ...(p.tags || []), p.name || ''].join(' ').toLowerCase();
const hasAny = (text, terms = []) => terms.some((t) => new RegExp(`\\b${t}s?\\b`, 'i').test(text));
const autoTemplate = (p) => TEMPLATES.find((t) => hasAny(haystack(p), t.include) && !hasAny(haystack(p), t.exclude)) || null;

// What the store will do with this product.
function stateOf(p) {
  const s = p.studio || {};
  const auto = autoTemplate(p);
  const tpl = tplById(s.template) || auto;
  let status;
  if (s.enabled === false) status = 'removed';
  else if (s.enabled === true) status = tpl ? 'added' : 'incomplete';
  else status = tpl ? 'auto' : 'none';
  const inStudio = status === 'added' || status === 'auto';
  return { status, tpl, auto, inStudio, live: inStudio && tpl?.enabled !== false, overridden: s.enabled === true || s.enabled === false || !!s.template };
}

const CHIP = {
  auto:       ['Automatic', 'bg-white/[0.06] text-white/50'],
  added:      ['Added', 'bg-emerald-500/15 text-emerald-400'],
  removed:    ['Removed', 'bg-red-500/15 text-red-400'],
  incomplete: ['Pick a type', 'bg-amber-500/15 text-amber-400'],
  none:       ['Not a studio item', 'bg-white/[0.04] text-white/30'],
};

export default function StudioPanel() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState({});
  const [filter, setFilter] = useState('in');   // in | out | removed | all
  const [slot, setSlot] = useState('all');      // all | top | bottom | outer
  const [q, setQ] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const d = await fetchProducts();
      if (d.success) setProducts(d.products);
      else setError('Could not load products.');
    } catch { setError('Could not load products. Check your connection.'); }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  // Save one product's studio settings. The screen updates at once and rolls back if the server says no.
  const save = async (p, patch) => {
    setError('');
    const before = p.studio;
    setBusy((b) => ({ ...b, [p._id]: true }));
    setProducts((all) => all.map((x) => (x._id === p._id ? { ...x, studio: { ...(x.studio || {}), ...patch } } : x)));
    try {
      const res = await setProductStudio(p._id, patch);
      if (!res.success) throw new Error(res.message || 'Save failed');
    } catch (e) {
      setProducts((all) => all.map((x) => (x._id === p._id ? { ...x, studio: before } : x)));
      setError(e.message || 'Save failed');
    }
    setBusy((b) => ({ ...b, [p._id]: false }));
  };

  const rows = useMemo(() => products.map((p) => ({ p, s: stateOf(p) })), [products]);

  const counts = useMemo(() => {
    const c = { top: 0, bottom: 0, outer: 0, notBuilt: 0 };
    rows.forEach(({ s }) => { if (s.live) c[s.tpl.slot] += 1; else if (s.inStudio) c.notBuilt += 1; });
    return c;
  }, [rows]);

  const shown = rows.filter(({ p, s }) => {
    if (filter === 'in' && !s.inStudio) return false;
    if (filter === 'out' && (s.inStudio || s.status === 'removed')) return false;
    if (filter === 'removed' && s.status !== 'removed') return false;
    if (slot !== 'all' && s.tpl?.slot !== slot) return false;
    if (q && !(p.name || '').toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });

  const tab = (id, label, n) => (
    <button key={id} onClick={() => setFilter(id)}
      className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${filter === id ? 'bg-white text-black' : 'bg-white/[0.06] text-white/60 hover:text-white'}`}>
      {label}{n !== undefined ? ` · ${n}` : ''}
    </button>
  );

  return (
    <div>
      <p className="text-white/40 text-sm max-w-2xl mb-5">
        Choose which products shoppers can try on in <span className="text-white/70">Build Your Fit</span>, and which 3D garment shape each one uses. Products are recognised automatically from their name and tags; use <span className="text-white/70">Remove</span> to keep one out or <span className="text-white/70">Add</span> to bring one in.
        Shoppers always see the product’s own photos, price, sizes and stock.
      </p>

      <div className="flex flex-wrap gap-2 mb-4">
        {['top', 'bottom', 'outer'].map((k) => (
          <div key={k} className="px-3 py-2 rounded-xl bg-[#0f0f0f] border border-white/[0.06] text-xs">
            <span className="text-white/40">{SLOT_LABEL[k]} live </span><span className="text-white font-semibold">{counts[k]}</span>
          </div>
        ))}
        {counts.notBuilt > 0 && (
          <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-400">
            {counts.notBuilt} waiting for a 3D model that isn’t built yet
          </div>
        )}
      </div>

      {error && <div className="mb-4 px-4 py-2.5 rounded-xl text-sm bg-red-500/10 text-red-400 border border-red-500/20">{error}</div>}

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {tab('in', 'In the studio', rows.filter((r) => r.s.inStudio).length)}
        {tab('out', 'Not in the studio', rows.filter((r) => !r.s.inStudio && r.s.status !== 'removed').length)}
        {tab('removed', 'Removed', rows.filter((r) => r.s.status === 'removed').length)}
        {tab('all', 'All', rows.length)}
        <select value={slot} onChange={(e) => setSlot(e.target.value)}
          className="ml-auto bg-[#0f0f0f] border border-white/10 text-white/70 text-xs rounded-lg px-3 py-2">
          <option value="all">All types</option>
          {Object.entries(SLOT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products…"
          className="bg-[#0f0f0f] border border-white/10 text-white text-xs rounded-lg px-3 py-2 w-44 placeholder-white/25" />
      </div>

      {loading ? (
        <p className="text-white/30 text-sm">Loading…</p>
      ) : shown.length === 0 ? (
        <div className="text-center py-16 text-white/30 text-sm border border-dashed border-white/10 rounded-2xl">Nothing here.</div>
      ) : (
        <div className="space-y-2">
          {shown.map(({ p, s }) => {
            const [chipText, chipCls] = CHIP[s.status];
            const working = !!busy[p._id];
            return (
              <div key={p._id} className={`flex flex-wrap items-center gap-3 bg-[#0f0f0f] border border-white/[0.06] rounded-xl p-3 ${working ? 'opacity-60' : ''}`}>
                <img src={p.image} alt="" className="w-11 h-14 object-contain bg-white/[0.04] rounded-md flex-shrink-0" />
                <div className="min-w-0 flex-1 basis-48">
                  <p className="text-white text-sm font-medium truncate">{p.name}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className={`text-[10px] px-2 py-0.5 rounded-full ${chipCls}`}>{chipText}</span>
                    {s.inStudio && s.tpl?.enabled === false && <span className="text-[10px] text-amber-400">3D model not built yet, so it isn’t shown</span>}
                  </div>
                </div>

                <select
                  value={p.studio?.template || ''} disabled={working}
                  onChange={(e) => save(p, { template: e.target.value || null })}
                  className="bg-[#161616] border border-white/10 text-white/80 text-xs rounded-lg px-2.5 py-2 w-44"
                  title="Which 3D garment this product is dressed on"
                >
                  <option value="">{s.auto ? `Auto: ${s.auto.id}` : 'Choose type…'}</option>
                  {TEMPLATES.map((t) => (
                    <option key={t.id} value={t.id}>{t.id} · {SLOT_LABEL[t.slot]}{t.enabled === false ? ' (not built)' : ''}</option>
                  ))}
                </select>

                {s.inStudio ? (
                  <button disabled={working} onClick={() => save(p, { enabled: false })}
                    className="px-3.5 py-2 text-xs rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 w-24">Remove</button>
                ) : (
                  <button disabled={working || !s.tpl} onClick={() => save(p, { enabled: true, template: p.studio?.template || s.auto?.id || null })}
                    className="px-3.5 py-2 text-xs rounded-lg bg-white text-black font-semibold hover:bg-white/90 disabled:opacity-30 w-24">Add</button>
                )}
                {s.overridden && (
                  <button disabled={working} onClick={() => save(p, { enabled: null, template: null })}
                    className="text-[11px] text-white/35 hover:text-white underline underline-offset-2" title="Forget my changes; let the studio decide">Reset</button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}