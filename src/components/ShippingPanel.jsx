import { useState, useEffect } from 'react';
import { fetchShipping, saveShipping } from '../lib/api';
import { CURRENCY } from '../context/CurrencyContext';

// Rows are kept as strings while typing so inputs can be cleared and retyped.
const toRows = (tiers) => tiers.map(t => ({ maxKg: String(t.maxKg), price: String(t.price) }));
const num = (v) => (v === '' ? NaN : Number(v));
const sortRows = (rows) => [...rows].sort((a, b) => num(a.maxKg) - num(b.maxKg));
const kg = (n) => (Number.isFinite(n) ? `${Math.round(n * 100) / 100}kg` : '?');

export default function ShippingPanel() {
  const [rows, setRows]       = useState([]);
  const [free, setFree]       = useState('');
  const [rate, setRate]       = useState('');   // price per kg typed by the admin
  const [saved, setSaved]     = useState('');   // JSON snapshot of what's stored, to detect edits
  const [isDefault, setIsDefault] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState(false);
  const [error, setError]     = useState('');
  const [toast, setToast]     = useState(null);

  const snapshot = (r, f) => JSON.stringify({ r, f });

  useEffect(() => {
    fetchShipping()
      .then(res => {
        if (!res.success) throw new Error();
        const r = toRows(res.tiers);
        const f = String(res.freeShippingThreshold ?? 0);
        setRows(r); setFree(f); setSaved(snapshot(r, f)); setIsDefault(!!res.isDefault);
      })
      .catch(() => setError("Cannot load shipping prices. Make sure the server is running and up to date."))
      .finally(() => setLoading(false));
  }, []);

  const showToast = (msg, type = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 2500);
  };

  const dirty = snapshot(rows, free) !== saved;

  const edit = (i, field, value) =>
    setRows(rs => rs.map((r, idx) => (idx === i ? { ...r, [field]: value } : r)));

  const priceFor = (maxKg, perKg) => String(Math.round(num(maxKg) * perKg * 100) / 100);

  // The per-kg price the ranges currently follow, or null if they were priced by hand
  const currentRate = (() => {
    if (!rows.length) return null;
    const first = Math.round((num(rows[0].price) / num(rows[0].maxKg)) * 100) / 100;
    return Number.isFinite(first) && rows.every(r => num(r.price) === Number(priceFor(r.maxKg, first))) ? first : null;
  })();

  const applyRate = () => {
    if (!(num(rate) >= 0)) return;
    setRows(rs => rs.map(r => ({ ...r, price: num(r.maxKg) > 0 ? priceFor(r.maxKg, num(rate)) : r.price })));
    setRate('');
    showToast('Prices updated. Press Save to keep them.');
  };

  const addRow = () => {
    const sorted = sortRows(rows);
    const last = sorted[sorted.length - 1];
    const nextKg = last ? Math.round((num(last.maxKg) + 1) * 100) / 100 : 2;
    setRows([...sorted, { maxKg: String(nextKg), price: currentRate !== null ? priceFor(nextKg, currentRate) : last ? last.price : '' }]);
  };

  const removeRow = (i) => setRows(rs => rs.filter((_, idx) => idx !== i));

  // Client-side checks mirror the server's, so mistakes show up before saving.
  const problem = (() => {
    if (rows.length === 0) return 'Add at least one weight range.';
    for (const r of rows) {
      if (!(num(r.maxKg) > 0)) return 'Every range needs a weight above 0.';
      if (!(num(r.price) >= 0)) return 'Every range needs a price (0 or more).';
    }
    const ws = rows.map(r => num(r.maxKg));
    if (new Set(ws).size !== ws.length) return 'Two ranges end at the same weight. Each weight must be different.';
    if (free !== '' && !(num(free) >= 0)) return 'Free shipping amount must be 0 or more.';
    return '';
  })();

  const save = async () => {
    if (problem) { showToast(problem, 'error'); return; }
    setSaving(true);
    try {
      const res = await saveShipping({
        tiers: sortRows(rows).map(r => ({ maxKg: num(r.maxKg), price: num(r.price) })),
        freeShippingThreshold: free === '' ? 0 : num(free),
      });
      if (!res.success) throw new Error(res.message || 'Could not save');
      const r = toRows(res.tiers);
      const f = String(res.freeShippingThreshold ?? 0);
      setRows(r); setFree(f); setSaved(snapshot(r, f)); setIsDefault(false);
      showToast('Shipping prices saved');
    } catch (err) {
      showToast(err.message || 'Could not save', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center py-24 text-white/30 text-sm">Loading shipping prices...</div>;
  }
  if (error) {
    return <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-sm rounded-xl px-4 py-3">{error}</div>;
  }

  const inputCls = 'w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-white/20 focus:outline-none focus:border-white/40';
  const sorted = sortRows(rows);

  return (
    <div className="space-y-6 max-w-3xl">
      <p className="text-white/40 text-sm">
        Set a shipping price for each weight range. Each range starts where the one before it ends, and a
        cart whose weight falls inside a range pays that range's price. Customers can also pick a different
        range at checkout. Prices are in {CURRENCY.name} ({CURRENCY.symbol}).
      </p>

      {isDefault && (
        <div className="bg-yellow-500/10 border border-yellow-500/20 text-yellow-300 text-sm rounded-xl px-4 py-3">
          These are placeholder prices ({CURRENCY.symbol}5 per kg). Edit them and press Save to make them your own.
        </div>
      )}

      {toast && (
        <div className={`fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-xl text-sm font-medium shadow-lg ${
          toast.type === 'error' ? 'bg-red-500 text-white' : 'bg-white text-black'
        }`}>{toast.msg}</div>
      )}

      {/* Free shipping */}
      <div className="bg-white/5 border border-white/10 rounded-xl p-4">
        <label className="block text-white text-sm font-semibold mb-1">Free shipping from</label>
        <p className="text-white/40 text-xs mb-3">Orders with a subtotal at or above this amount ship free. Leave at 0 to turn free shipping off.</p>
        <div className="flex items-center gap-2 max-w-xs">
          <span className="text-white/50 text-sm">{CURRENCY.symbol}</span>
          <input type="number" min="0" step="1" value={free} onChange={e => setFree(e.target.value)} className={inputCls} />
        </div>
      </div>

      {/* Price per kg */}
      <div className="bg-white/5 border border-white/10 rounded-xl p-4">
        <label className="block text-white text-sm font-semibold mb-1">Price per kg</label>
        <p className="text-white/40 text-xs mb-3">
          Sets every range below to its upper weight × this price. You can still edit any range by hand.
          {currentRate !== null ? ` Current: ${CURRENCY.symbol}${currentRate} per kg.` : ' Current ranges have custom prices.'}
        </p>
        <div className="flex items-center gap-2 max-w-sm">
          <span className="text-white/50 text-sm">{CURRENCY.symbol}</span>
          <input type="number" min="0" step="0.5" value={rate} aria-label="Price per kg"
            placeholder={currentRate !== null ? String(currentRate) : 'e.g. 5'}
            onChange={e => setRate(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && applyRate()}
            className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-white/20 focus:outline-none focus:border-white/40" />
          <button type="button" onClick={applyRate} disabled={!(num(rate) >= 0)}
            className="whitespace-nowrap bg-white/10 hover:bg-white/20 text-white text-sm font-medium rounded-lg px-4 py-2 disabled:opacity-30 disabled:cursor-not-allowed">
            Apply to all
          </button>
        </div>
      </div>

      {/* Ranges */}
      <div className="bg-white/5 border border-white/10 rounded-xl p-4">
        <div className="hidden sm:grid grid-cols-[1fr_130px_130px_40px] gap-3 text-white/40 text-[11px] uppercase tracking-wider px-1 mb-2">
          <span>Weight range</span><span>Up to (kg)</span><span>Price ({CURRENCY.symbol})</span><span />
        </div>

        <div className="space-y-2">
          {rows.map((r, i) => {
            const pos = sorted.indexOf(r);
            const from = pos > 0 ? num(sorted[pos - 1].maxKg) : 0;
            return (
              <div key={i} className="grid grid-cols-[1fr_96px_96px_36px] sm:grid-cols-[1fr_130px_130px_40px] gap-3 items-center">
                <span className="text-white/60 text-sm">{kg(from)} to {kg(num(r.maxKg))}</span>
                <input type="number" min="0.1" step="0.5" value={r.maxKg} aria-label="Up to kg"
                  onChange={e => edit(i, 'maxKg', e.target.value)}
                  onBlur={() => setRows(rs => sortRows(rs))} className={inputCls} />
                <input type="number" min="0" step="1" value={r.price} aria-label="Price"
                  onChange={e => edit(i, 'price', e.target.value)} className={inputCls} />
                <button type="button" onClick={() => removeRow(i)} aria-label="Remove range"
                  className="text-white/30 hover:text-red-400 text-xl leading-none">×</button>
              </div>
            );
          })}
        </div>

        <button type="button" onClick={addRow}
          className="mt-4 text-sm text-white/70 hover:text-white border border-white/15 hover:border-white/40 rounded-lg px-4 py-2">
          + Add range
        </button>
      </div>

      {problem && dirty && <p className="text-red-400 text-sm">{problem}</p>}

      <div className="flex items-center gap-3">
        <button type="button" onClick={save} disabled={!dirty || saving || !!problem}
          className="bg-white text-black text-sm font-semibold rounded-lg px-6 py-2.5 disabled:opacity-30 disabled:cursor-not-allowed">
          {saving ? 'Saving...' : 'Save prices'}
        </button>
        {!dirty && !isDefault && <span className="text-white/30 text-xs">All changes saved</span>}
      </div>
    </div>
  );
}