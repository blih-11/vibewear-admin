import { TEMPLATES, TYPE_LABEL, toggleType, byId } from '../lib/studio';

// value = { hidden: boolean, types: string[] }. No types and not hidden = automatic.
export default function StudioTypePicker({ value, onChange, auto, disabled }) {
  const chip = (on) => `px-3 py-1.5 rounded-lg text-xs transition-all disabled:opacity-50 ${on
    ? 'bg-white text-black font-medium' : 'bg-white/5 text-white/60 hover:bg-white/10 border border-white/10'}`;
  const automatic = !value.hidden && value.types.length === 0;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={disabled} className={chip(automatic)} onClick={() => onChange({ hidden: false, types: [] })}>
          Automatic{auto ? ` (${TYPE_LABEL[auto.id] || auto.id})` : ''}
        </button>
        <button type="button" disabled={disabled} className={chip(value.hidden)} onClick={() => onChange({ hidden: true, types: [] })}>
          Don’t show
        </button>
      </div>
      {['top', 'bottom'].map((slot) => (
        <div key={slot} className="flex flex-wrap items-center gap-2">
          <span className="text-white/30 text-[11px] w-14">{slot === 'top' ? 'Tops' : 'Bottoms'}</span>
          {TEMPLATES.filter((t) => t.slot === slot).map((t) => (
            <button key={t.id} type="button" disabled={disabled} className={chip(value.types.includes(t.id))}
              onClick={() => onChange({ hidden: false, types: toggleType(value.types, t.id) })}>
              {TYPE_LABEL[t.id] || t.id}{t.enabled === false ? ' (not built)' : ''}
            </button>
          ))}
        </div>
      ))}
      {value.types.includes('jacket') && value.types.includes('tank') && (
        <p className="text-emerald-400 text-[11px]">Jacket + Sleeveless shows as one Vest in the store.</p>
      )}
      {value.types.some((id) => byId(id)?.enabled === false) && (
        <p className="text-amber-400 text-[11px]">A type marked “not built” has no 3D model yet, so the store skips it.</p>
      )}
    </div>
  );
}
