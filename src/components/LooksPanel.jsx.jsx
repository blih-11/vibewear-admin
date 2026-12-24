import { useEffect, useMemo, useState } from 'react';
import { useCurrency } from '../context/CurrencyContext';
import { fetchProducts, fetchLooks, createLook, updateLook, deleteLook } from '../lib/api';
import { getSizes } from '../lib/sizes';

// Admin panel for the home page's "Shop the Look" section. Each look is a photo plus
// the products worn in it. There is no name: the photo is the label. When a shopper taps
// the + on a look, they see exactly these products, with live prices, sizes and stock.
export default function LooksPanel() {
  const { formatPrice } = useCurrency();
  const [looks, setLooks] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // null | 'new' | look object
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [l, p] = await Promise.all([fetchLooks(), fetchProducts()]);
      if (l.success) setLooks(l.looks);
      if (p.success) setProducts(p.products);
    } catch {
      setError('Could not load looks. Make sure the server is running and up to date.');
    }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const handleDelete = async (look) => {
    if (!window.confirm('Delete this look? The products themselves stay untouched.')) return;
    const res = await deleteLook(look._id);
    if (res.success) setLooks(prev => prev.filter(l => l._id !== look._id));
    else setError(res.message || 'Delete failed');
  };

  const toggleActive = async (look) => {
    const fd = new FormData();
    fd.append('active', String(!look.active));
    const res = await updateLook(look._id, fd);
    if (res.success) setLooks(prev => prev.map(l => l._id === look._id ? { ...l, active: !look.active } : l));
    else setError(res.message || 'Update failed');
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-5 gap-4">
        <p className="text-white/40 text-sm max-w-xl">
          Upload a photo and pick the products worn in it. On the home page, shoppers tap the + on the photo to see
          those products and add them to the cart. The home page shows the newest 4 visible looks, so hide older ones to make room.
        </p>
        <button onClick={() => { setError(''); setEditing('new'); }}
          className="bg-white text-black text-sm font-semibold px-4 py-2 rounded-xl hover:bg-white/90 flex-shrink-0">
          + New Look
        </button>
      </div>

      {error && <div className="mb-4 px-4 py-2.5 rounded-xl text-sm bg-red-500/10 text-red-400 border border-red-500/20">{error}</div>}

      {loading ? (
        <p className="text-white/30 text-sm">Loading…</p>
      ) : looks.length === 0 ? (
        <div className="text-center py-16 text-white/30 text-sm border border-dashed border-white/10 rounded-2xl">
          No looks yet. Create your first one. Until you do, the home page shows the built-in placeholder photos.
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {looks.map(look => (
            <div key={look._id} className={`bg-[#0f0f0f] border border-white/[0.06] rounded-2xl overflow-hidden ${look.active ? '' : 'opacity-50'}`}>
              <div className="aspect-[3/4] bg-white/[0.03]">
                <img src={look.image} alt="" className="w-full h-full object-cover" />
              </div>
              <div className="p-3">
                <p className="text-white/50 text-xs">
                  {look.items.length} product{look.items.length === 1 ? '' : 's'}{look.active ? '' : ' · hidden'}
                </p>
                <ul className="mt-1.5 space-y-0.5">
                  {look.items.map(i => (
                    <li key={i._id} className="flex justify-between text-[11px] text-white/50">
                      <span className="truncate pr-2">{i.name}</span><span>{formatPrice(i.price)}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2 mt-3">
                  <button onClick={() => { setError(''); setEditing(look); }} className="flex-1 py-1.5 text-xs rounded-lg bg-white/[0.06] text-white/70 hover:text-white">Edit</button>
                  <button onClick={() => toggleActive(look)} className="flex-1 py-1.5 text-xs rounded-lg bg-white/[0.06] text-white/70 hover:text-white">{look.active ? 'Hide' : 'Show'}</button>
                  <button onClick={() => handleDelete(look)} className="flex-1 py-1.5 text-xs rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20">Delete</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <LookForm
          look={editing === 'new' ? null : editing}
          products={products}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}
    </div>
  );
}

function LookForm({ look, products, onClose, onSaved }) {
  const { formatPrice } = useCurrency();
  const [selected, setSelected] = useState(() => (look?.items || []).map(i => i._id));
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(look?.image || '');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const selectedProducts = useMemo(
    () => selected.map(id => products.find(p => p._id === id)).filter(Boolean),
    [selected, products]
  );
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
    if (!look && !file) return setError('Upload the look photo.');
    if (selected.length < 1) return setError('Pick at least 1 product.');

    const fd = new FormData();
    fd.append('items', JSON.stringify(selected));
    if (file) fd.append('image', file);

    setSaving(true);
    try {
      const res = look ? await updateLook(look._id, fd) : await createLook(fd);
      if (res.success) onSaved();
      else setError(res.message || 'Save failed');
    } catch {
      setError('Network error. Try again.');
    }
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-[#0f0f0f] border border-white/10 rounded-2xl w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 border-b border-white/[0.06] shrink-0">
          <h2 className="text-white font-bold">{look ? 'Edit Look' : 'New Look'}</h2>
          <button onClick={onClose} className="text-white/40 hover:text-white text-xl leading-none">×</button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 content-start">
          {/* Left: photo + what's selected */}
          <div className="space-y-4 min-w-0">
            <div>
              <label className="text-white/40 text-xs uppercase tracking-wider">Look photo (portrait works best)</label>
              <label className="mt-1 block cursor-pointer border border-dashed border-white/15 rounded-xl overflow-hidden hover:border-white/30">
                {preview
                  ? <img src={preview} alt="" className="block w-full h-[42dvh] md:h-auto md:aspect-[3/4] object-contain md:object-cover bg-white/[0.03]" />
                  : <div className="h-[42dvh] md:h-auto md:aspect-[3/4] flex items-center justify-center text-white/30 text-sm">Click to upload</div>}
                <input type="file" accept="image/*" onChange={onFile} className="hidden" />
              </label>
            </div>

            <div className="bg-white/[0.04] rounded-xl p-4">
              <p className="text-white/40 text-xs uppercase tracking-wider mb-2">Shown when shoppers tap +</p>
              {selectedProducts.length === 0 ? (
                <p className="text-white/25 text-xs">No products selected yet.</p>
              ) : selectedProducts.map(p => (
                <div key={p._id} className="flex justify-between text-xs text-white/70 py-0.5">
                  <span className="truncate pr-2">{p.name}</span><span>{formatPrice(p.price)}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Right: product picker */}
          <div className="min-w-0">
            <label className="text-white/40 text-xs uppercase tracking-wider">Products in this look ({selected.length})</label>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search products…"
              className="w-full mt-1 mb-2 bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2 text-white text-sm outline-none focus:border-white/30" />
            <div className="md:max-h-[480px] md:overflow-auto space-y-1 md:pr-1">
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

        <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-white/[0.06] flex flex-wrap items-center gap-3 shrink-0">
          {error && <p className="text-red-400 text-xs flex-1">{error}</p>}
          <div className="flex-1" />
          <button onClick={onClose} className="px-4 py-2 text-sm text-white/50 hover:text-white">Cancel</button>
          <button onClick={save} disabled={saving} className="bg-white text-black text-sm font-semibold px-5 py-2 rounded-xl disabled:opacity-50">
            {saving ? 'Saving…' : look ? 'Save changes' : 'Create look'}
          </button>
        </div>
      </div>
    </div>
  );
}