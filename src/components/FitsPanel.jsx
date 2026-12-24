import { useEffect, useMemo, useState } from 'react';
import { useCurrency } from '../context/CurrencyContext';
import { fetchProducts, fetchFits, createFit, updateFit, deleteFit } from '../lib/api';
import { getSizes } from '../lib/sizes';

// Admin panel for "Curated For You" fits — a flat-lay photo + a hand-picked set of
// EXISTING products. Prices are never typed in here: the total is always the sum of
// the selected products' live prices, so it can't drift out of sync.
export default function FitsPanel() {
  const { formatPrice } = useCurrency();
  const [fits, setFits] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // null | 'new' | fit object
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [f, p] = await Promise.all([fetchFits(), fetchProducts()]);
      if (f.success) setFits(f.fits);
      if (p.success) setProducts(p.products);
    } catch {
      setError('Could not load fits. Check your connection.');
    }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const fitTotal = (fit) => (fit.items || []).reduce((s, i) => s + (i.price || 0), 0);

  const handleDelete = async (fit) => {
    if (!window.confirm(`Delete "${fit.name}"? The products themselves stay untouched.`)) return;
    const res = await deleteFit(fit._id);
    if (res.success) setFits(prev => prev.filter(f => f._id !== fit._id));
    else setError(res.message || 'Delete failed');
  };

  const toggleActive = async (fit) => {
    const fd = new FormData();
    fd.append('active', String(!fit.active));
    const res = await updateFit(fit._id, fd);
    if (res.success) setFits(prev => prev.map(f => f._id === fit._id ? { ...f, active: !fit.active } : f));
    else setError(res.message || 'Update failed');
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-5">
        <p className="text-white/40 text-sm max-w-xl">
          Bundle existing products into a look. Shoppers see it under “Curated For You”, pick sizes, and pay the combined total with a per-item breakdown.
        </p>
        <button onClick={() => { setError(''); setEditing('new'); }}
          className="bg-white text-black text-sm font-semibold px-4 py-2 rounded-xl hover:bg-white/90 flex-shrink-0">
          + New Fit
        </button>
      </div>

      {error && <div className="mb-4 px-4 py-2.5 rounded-xl text-sm bg-red-500/10 text-red-400 border border-red-500/20">{error}</div>}

      {loading ? (
        <p className="text-white/30 text-sm">Loading…</p>
      ) : fits.length === 0 ? (
        <div className="text-center py-16 text-white/30 text-sm border border-dashed border-white/10 rounded-2xl">No fits yet — create your first one.</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {fits.map(fit => (
            <div key={fit._id} className={`bg-[#0f0f0f] border border-white/[0.06] rounded-2xl overflow-hidden ${fit.active ? '' : 'opacity-50'}`}>
              <div className="aspect-[4/3] bg-white/[0.03]">
                <img src={fit.image} alt={fit.name} className="w-full h-full object-contain" />
              </div>
              <div className="p-4">
                <p className="text-white font-semibold text-sm">{fit.name}</p>
                <p className="text-white/40 text-xs mt-0.5">{fit.items.length} items · {formatPrice(fitTotal(fit))}</p>
                <ul className="mt-2 space-y-0.5">
                  {fit.items.map(i => (
                    <li key={i._id} className="flex justify-between text-[11px] text-white/50">
                      <span className="truncate pr-2">{i.name}</span><span>{formatPrice(i.price)}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2 mt-4">
                  <button onClick={() => { setError(''); setEditing(fit); }} className="flex-1 py-1.5 text-xs rounded-lg bg-white/[0.06] text-white/70 hover:text-white">Edit</button>
                  <button onClick={() => toggleActive(fit)} className="flex-1 py-1.5 text-xs rounded-lg bg-white/[0.06] text-white/70 hover:text-white">{fit.active ? 'Hide' : 'Show'}</button>
                  <button onClick={() => handleDelete(fit)} className="flex-1 py-1.5 text-xs rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20">Delete</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <FitForm
          fit={editing === 'new' ? null : editing}
          products={products}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}
    </div>
  );
}

function FitForm({ fit, products, onClose, onSaved }) {
  const { formatPrice } = useCurrency();
  const [name, setName] = useState(fit?.name || '');
  const [selected, setSelected] = useState(() => (fit?.items || []).map(i => i._id));
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(fit?.image || '');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const selectedProducts = useMemo(
    () => selected.map(id => products.find(p => p._id === id)).filter(Boolean),
    [selected, products]
  );
  const total = selectedProducts.reduce((s, p) => s + p.price, 0);

  const legacy = products.filter(p => p.category?.includes('curated-for-you'));
  const filtered = products.filter(p => p.name.toLowerCase().includes(search.toLowerCase()));
  const toggle = (id) => setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

  const onFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const save = async () => {
    setError('');
    if (!name.trim()) return setError('Give the fit a name.');
    if (!fit && !file) return setError('Upload the fit image.');
    if (selected.length < 2) return setError('Pick at least 2 products.');

    const fd = new FormData();
    fd.append('name', name.trim());
    fd.append('items', JSON.stringify(selected));
    if (file) fd.append('image', file);

    setSaving(true);
    try {
      const res = fit ? await updateFit(fit._id, fd) : await createFit(fd);
      if (res.success) onSaved();
      else setError(res.message || 'Save failed');
    } catch {
      setError('Network error — try again.');
    }
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-auto">
      <div className="bg-[#0f0f0f] border border-white/10 rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.06] sticky top-0 bg-[#0f0f0f] z-10">
          <h2 className="text-white font-bold">{fit ? 'Edit Fit' : 'New Fit'}</h2>
          <button onClick={onClose} className="text-white/40 hover:text-white text-xl leading-none">×</button>
        </div>

        <div className="p-6 grid md:grid-cols-2 gap-6">
          {/* Left: name + image + breakdown */}
          <div className="space-y-4">
            <div>
              <label className="text-white/40 text-xs uppercase tracking-wider">Fit name</label>
              <input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Olive Weekend Fit"
                className="w-full mt-1 bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2 text-white text-sm outline-none focus:border-white/30" />
            </div>

            <div>
              <label className="text-white/40 text-xs uppercase tracking-wider">Fit image (the full outfit photo)</label>
              <label className="mt-1 block cursor-pointer border border-dashed border-white/15 rounded-xl overflow-hidden hover:border-white/30">
                {preview
                  ? <img src={preview} alt="" className="w-full aspect-[4/3] object-contain bg-white/[0.03]" />
                  : <div className="aspect-[4/3] flex items-center justify-center text-white/30 text-sm">Click to upload</div>}
                <input type="file" accept="image/*" onChange={onFile} className="hidden" />
              </label>
            </div>

            <div className="bg-white/[0.04] rounded-xl p-4">
              <p className="text-white/40 text-xs uppercase tracking-wider mb-2">Price breakdown (live)</p>
              {selectedProducts.length === 0 ? (
                <p className="text-white/25 text-xs">No products selected yet.</p>
              ) : (
                <>
                  {selectedProducts.map(p => (
                    <div key={p._id} className="flex justify-between text-xs text-white/70 py-0.5">
                      <span className="truncate pr-2">{p.name}</span><span>{formatPrice(p.price)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between text-sm text-white font-bold border-t border-white/10 mt-2 pt-2">
                    <span>Total</span><span>{formatPrice(total)}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Right: product picker */}
          <div>
            <label className="text-white/40 text-xs uppercase tracking-wider">Products in this fit ({selected.length})</label>
            {legacy.length > 0 && (
              <button type="button"
                onClick={() => setSelected(prev => [...new Set([...prev, ...legacy.map(p => p._id)])])}
                className="w-full mt-1 text-left text-[11px] text-white/60 bg-white/[0.04] hover:bg-white/[0.08] rounded-lg px-3 py-2">
                + Add the {legacy.length} “Curated For You” product{legacy.length === 1 ? '' : 's'} (they still show on the homepage as single items until bundled)
              </button>
            )}
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search products…"
              className="w-full mt-1 mb-2 bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2 text-white text-sm outline-none focus:border-white/30" />
            <div className="max-h-[420px] overflow-auto space-y-1 pr-1">
              {filtered.map(p => {
                const on = selected.includes(p._id);
                return (
                  <button key={p._id} type="button" onClick={() => toggle(p._id)}
                    className={`w-full flex items-center gap-3 p-2 rounded-xl text-left border transition-all ${on ? 'bg-white/10 border-white/30' : 'bg-white/[0.03] border-transparent hover:bg-white/[0.06]'}`}>
                    <img src={p.image} alt="" className="w-10 h-12 object-cover rounded-md flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-white text-xs font-medium truncate">{p.name}</p>
                      <p className="text-white/40 text-[11px]">{formatPrice(p.price)}{getSizes(p).length ? ` · ${getSizes(p).join(', ')}` : ''}</p>
                    </div>
                    <span className={`w-4 h-4 rounded border flex items-center justify-center text-[10px] flex-shrink-0 ${on ? 'bg-white text-black border-white' : 'border-white/30'}`}>{on ? '✓' : ''}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-white/[0.06] flex items-center gap-3 sticky bottom-0 bg-[#0f0f0f]">
          {error && <p className="text-red-400 text-xs flex-1">{error}</p>}
          <div className="flex-1" />
          <button onClick={onClose} className="px-4 py-2 text-sm text-white/50 hover:text-white">Cancel</button>
          <button onClick={save} disabled={saving} className="bg-white text-black text-sm font-semibold px-5 py-2 rounded-xl disabled:opacity-50">
            {saving ? 'Saving…' : fit ? 'Save changes' : 'Create fit'}
          </button>
        </div>
      </div>
    </div>
  );
}
