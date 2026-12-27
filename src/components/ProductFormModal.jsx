import { visibleTags, isPositionTag } from '../lib/sectionOrder';
import { useState, useEffect, useRef } from 'react';
import { fetchCategories, createCategory, deleteCategory } from '../lib/api';
import { PRESET_SIZES, cleanSizes, isOneSize } from '../lib/sizes';
import StudioTypePicker from './StudioTypePicker';
import { autoTemplate, parseTypes } from '../lib/studio';

const ALL_COLORS  = ['Black','White','Grey','Indigo','Blue'];

// Trims, drops blanks and repeats ignoring case, so "black" doesn't sit next to "Black".
function cleanColors(list) {
  const seen = new Map();
  [...ALL_COLORS, ...list].forEach(c => {
    const name = String(c).trim();
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
  });
  const wanted = new Set(list.map(c => String(c).trim().toLowerCase()));
  return [...seen].filter(([key]) => wanted.has(key)).map(([, name]) => name);
}

const EMPTY = {
  name: '', price: '', originalPrice: '', weight: '', description: '',
  category: [], sizes: [], sizeRequired: null, colors: [], tags: '',
  isNew: false, isSale: false, inStock: true,
  stockQty: '', maxPerOrder: '', limitedEdition: false, // limited quantity: stockQty blank = 1 unit, maxPerOrder blank = no extra cap
};

// Cloudinary's own account cap sits at 10MB/image (independent of anything our
// server allows) — so rather than block large uploads, downscale/re-encode
// anything over that so it just goes through. Small files pass through untouched.
const CLOUDINARY_SAFE_LIMIT = 9 * 1024 * 1024; // leave a little headroom under 10MB
async function compressImageIfNeeded(file, maxDimension = 2400, quality = 0.85) {
  if (file.size <= CLOUDINARY_SAFE_LIMIT) return file;

  try {
    const objectUrl = URL.createObjectURL(file);
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload  = () => resolve(image);
      image.onerror = reject;
      image.src = objectUrl;
    });

    let { width, height } = img;
    if (width > maxDimension || height > maxDimension) {
      const scale = maxDimension / Math.max(width, height);
      width = Math.round(width * scale);
      height = Math.round(height * scale);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(img, 0, 0, width, height);

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    URL.revokeObjectURL(objectUrl);

    if (!blob) return file; // canvas export failed for some reason — fall back to the original
    return new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' });
  } catch {
    return file; // if anything above throws, just send the original and let the server report it
  }
}

export default function ProductFormModal({ product, onClose, onSave }) {
  const [form, setForm]           = useState(EMPTY);
  const [imageFiles, setImageFiles] = useState([]);
  const [imagePreviews, setImagePreviews] = useState([]);
  const [saving, setSaving]       = useState(false);
  const [error, setError]         = useState('');
  const fileRef                   = useRef();
  const isEdit                    = !!product;

  // Categories (customer-facing) + Sections (curated placements like Featured
  // Editorial) both live in the same Category collection, distinguished by `type`.
  const [categories, setCategories] = useState([]);
  const [sections, setSections]     = useState([]);
  const [newCatName, setNewCatName]     = useState('');
  const [newSectionName, setNewSectionName] = useState('');
  const [addingCat, setAddingCat]         = useState(false);
  const [addingSection, setAddingSection] = useState(false);

  const loadCategories = () => {
    fetchCategories({ type: 'category' }).then(res => { if (res.success) setCategories(res.categories); });
    fetchCategories({ type: 'section' }).then(res => { if (res.success) setSections(res.categories); });
  };

  useEffect(() => { loadCategories(); }, []);

  const handleAddCategory = async (type) => {
    const name = type === 'section' ? newSectionName.trim() : newCatName.trim();
    if (!name) return;
    const setAdding = type === 'section' ? setAddingSection : setAddingCat;
    setAdding(true);
    try {
      const res = await createCategory(name, type);
      if (!res.success) throw new Error(res.message || 'Could not create');
      if (type === 'section') { setNewSectionName(''); } else { setNewCatName(''); }
      loadCategories();
      // Auto-select the newly created tag on this product
      setForm(p => ({ ...p, category: [...p.category, res.category.slug] }));
    } catch (err) {
      setError(err.message || 'Could not create category');
    } finally {
      setAdding(false);
    }
  };

  const handleDeleteCategory = async (cat) => {
    if (!window.confirm(`Delete "${cat.name}"? It will be removed for all products. The products themselves are not deleted.`)) return;
    try {
      const res = await deleteCategory(cat._id);
      if (!res.success) throw new Error(res.message || 'Could not delete');
      setForm(p => ({ ...p, category: p.category.filter(s => s !== cat.slug) }));
      loadCategories();
      setError('');
    } catch (err) {
      setError(err.message || 'Could not delete');
    }
  };

  // Build Your Fit type(s) for this product
  const [studioPick, setStudioPick] = useState({ hidden: false, types: [] });
  const studioTouched = useRef(false);

  useEffect(() => {
    if (product) {
      setStudioPick({ hidden: product.studio?.enabled === false, types: parseTypes(product.studio?.template) });
      studioTouched.current = false;
      setForm({
        name:          product.name || '',
        price:         product.price || '',
        originalPrice: product.originalPrice || '',
        weight:        product.weight ?? '',
        description:   product.description || '',
        category:      product.category || [],
        sizes:         cleanSizes(product.sizes),
        sizeRequired:  product.sizeRequired ?? cleanSizes(product.sizes).length > 0,
        colors:        product.colors || [],
        tags:          visibleTags(product).join(', '),
        isNew:         product.isNew || false,
        isSale:        product.isSale || false,
        inStock:       product.inStock !== false,
        stockQty:      product.stockQty ?? '',
        maxPerOrder:   product.maxPerOrder ?? '',
        limitedEdition: product.limitedEdition || false,
      });
      setImagePreviews(product.images || (product.image ? [product.image] : []));
    }
  }, [product]);

  const handleImages = async (e) => {
    const rawFiles = Array.from(e.target.files);
    if (!rawFiles.length) return;

    // Instant previews from the originals so the UI doesn't feel like it's hanging
    setImagePreviews(rawFiles.map(f => URL.createObjectURL(f)));

    // Cloudinary's own account-level cap (10MB/image on free/basic plans) can't be
    // raised from our server code — it's enforced on their end regardless of what
    // Multer allows through. So instead of surfacing that as an error, shrink any
    // oversized image client-side before it's ever sent, so uploads just work.
    const processed = await Promise.all(rawFiles.map(compressImageIfNeeded));
    setImageFiles(processed);
  };

  const toggleArr = (field, val) => {
    setForm(p => ({
      ...p,
      [field]: p[field].includes(val)
        ? p[field].filter(x => x !== val)
        : [...p[field], val],
    }));
  };

  const [customSize, setCustomSize] = useState('');
  const typedSizes = () => customSize.split(',').map(s => s.trim()).filter(Boolean);

  const addCustomSize = () => {
    const typed = typedSizes();
    if (typed.some(isOneSize)) return setError('"One Size" is not a size. Choose "No size needed" instead.');
    setForm(p => ({ ...p, sizes: cleanSizes([...p.sizes, ...typed]) }));
    setCustomSize('');
    setError('');
  };

  const [customColor, setCustomColor] = useState('');
  const typedColors = () => customColor.split(',').map(c => c.trim()).filter(Boolean);

  const addCustomColor = () => {
    setForm(p => ({ ...p, colors: cleanColors([...p.colors, ...typedColors()]) }));
    setCustomColor('');
  };

  const handleSubmit = async () => {
    if (!form.name.trim()) return setError('Product name is required');
    if (!form.price)        return setError('Price is required');
    if (!form.category.length) return setError('Select at least one category');
    if (!isEdit && !imageFiles.length && !imagePreviews.length) return setError('Upload at least one image');

    if (form.sizeRequired === null) return setError('Choose whether this product needs a size');
    // Include anything still typed in the custom size box
    const sizes = form.sizeRequired ? cleanSizes([...form.sizes, ...typedSizes()]) : [];
    if (form.sizeRequired && !sizes.length) return setError('Add at least one size');

    setError('');
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('name',          form.name.trim());
      fd.append('price',         form.price);
      fd.append('originalPrice', form.originalPrice || '');
      fd.append('weight',        form.weight || '');
      fd.append('description',   form.description);
      fd.append('category',      JSON.stringify(form.category));
      fd.append('sizes',         JSON.stringify(sizes));
      fd.append('sizeRequired',  String(form.sizeRequired));
      // Include anything still typed in the custom color box
      fd.append('colors',        JSON.stringify(cleanColors([...form.colors, ...typedColors()])));
      fd.append('tags',          JSON.stringify([
        ...form.tags.split(',').map(t => t.trim()).filter(Boolean),
        ...(product?.tags || []).filter(isPositionTag), // home section positions
      ]));
      fd.append('isNew',         form.isNew);
      fd.append('isSale',        form.isSale);
      fd.append('inStock',       form.inStock);
      fd.append('stockQty',      form.stockQty === '' ? '' : String(Math.max(0, Math.floor(Number(form.stockQty) || 0))));
      fd.append('maxPerOrder',   form.maxPerOrder === '' ? '' : String(Math.max(1, Math.floor(Number(form.maxPerOrder) || 1))));
      fd.append('limitedEdition', form.limitedEdition);

      if (imageFiles.length > 0) {
        imageFiles.forEach(f => fd.append('images', f));
      } else if (isEdit) {
        // Keep existing images
        fd.append('image',  product.image || '');
        fd.append('images', JSON.stringify(product.images || []));
      }

      // Only send the studio setting when the admin changed it
      const studioPatch = !studioTouched.current ? null : {
        enabled: studioPick.hidden ? false : studioPick.types.length ? true : null,
        template: studioPick.types.join(',') || null,
      };

      await onSave(fd, product?._id, studioPatch);
    } catch (err) {
      setError(err.message || 'Something went wrong');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="bg-[#111] border border-white/10 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-white/10 sticky top-0 bg-[#111] z-10">
          <h2 className="text-white font-bold text-lg">
            {isEdit ? 'Edit Product' : 'Add New Product'}
          </h2>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white/10 text-white/60 hover:text-white transition-colors">
            ✕
          </button>
        </div>

        <div className="p-6 space-y-6">
          {error && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3 text-red-400 text-sm">
              ⚠️ {error}
            </div>
          )}

          {/* Images */}
          <div>
            <label className="block text-white/70 text-sm font-medium mb-2">Product Images</label>
            <div
              onClick={() => fileRef.current?.click()}
              className="border-2 border-dashed border-white/20 rounded-xl p-6 text-center cursor-pointer hover:border-white/40 transition-colors"
            >
              {imagePreviews.length > 0 ? (
                <div className="flex gap-3 flex-wrap justify-center">
                  {imagePreviews.map((src, i) => (
                    <img key={i} src={src} alt="" className="w-20 h-20 object-cover rounded-lg" />
                  ))}
                  <div className="w-20 h-20 border border-dashed border-white/30 rounded-lg flex items-center justify-center text-white/40 text-2xl">+</div>
                </div>
              ) : (
                <div>
                  <div className="text-3xl mb-2">📷</div>
                  <p className="text-white/50 text-sm">Click to upload images</p>
                  <p className="text-white/30 text-xs mt-1">JPG, PNG — any size, large images are auto-optimized</p>
                </div>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={handleImages} />
          </div>

          {/* Name */}
          <div>
            <label className="block text-white/70 text-sm font-medium mb-2">Product Name *</label>
            <input
              value={form.name}
              onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Wave Fit Vol.1"
              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-colors"
            />
          </div>

          {/* Price row */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-white/70 text-sm font-medium mb-2">Price (GHS ₵) *</label>
              <input
                type="number" step="0.01" min="0"
                value={form.price}
                onChange={e => setForm(p => ({ ...p, price: e.target.value }))}
                placeholder="49.99"
                className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-colors"
              />
            </div>
            <div>
              <label className="block text-white/70 text-sm font-medium mb-2">
                Original Price (GHS ₵) <span className="text-white/30 font-normal">(if on sale)</span>
              </label>
              <input
                type="number" step="0.01" min="0"
                value={form.originalPrice}
                onChange={e => setForm(p => ({ ...p, originalPrice: e.target.value }))}
                placeholder="69.99"
                className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-colors"
              />
            </div>
          </div>

          {/* Weight — used to calculate shipping at checkout */}
          <div>
            <label className="block text-white/70 text-sm font-medium mb-2">
              Weight (kg) <span className="text-white/30 font-normal">— used for shipping calculation</span>
            </label>
            <input
              type="number" step="0.05" min="0"
              value={form.weight}
              onChange={e => setForm(p => ({ ...p, weight: e.target.value }))}
              placeholder="0.3"
              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-colors"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-white/70 text-sm font-medium mb-2">Description</label>
            <textarea
              value={form.description}
              onChange={e => setForm(p => ({ ...p, description: e.target.value }))}
              rows={3}
              placeholder="Product description..."
              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-colors resize-none"
            />
          </div>

          {/* Category — customer-facing (shows in the Shop dropdown / filters) */}
          <div>
            <label className="block text-white/70 text-sm font-medium mb-2">Category *</label>
            <div className="flex flex-wrap gap-2 mb-2">
              {categories.map(cat => (
                <span key={cat._id} className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => toggleArr('category', cat.slug)}
                  className={`px-4 py-2 rounded-xl text-sm font-medium transition-all capitalize ${
                    form.category.includes(cat.slug)
                      ? 'bg-white text-black'
                      : 'bg-white/5 text-white/60 hover:bg-white/10 border border-white/10'
                  }`}
                >
                  {cat.name}
                </button>
                <button type="button" onClick={() => handleDeleteCategory(cat)} title={`Delete ${cat.name}`} aria-label={`Delete ${cat.name}`}
                  className="w-6 h-6 rounded-md text-white/30 hover:text-red-400 hover:bg-red-500/10 text-xs">✕</button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={newCatName}
                onChange={e => setNewCatName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), handleAddCategory('category'))}
                placeholder="New category name..."
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-colors"
              />
              <button
                type="button"
                onClick={() => handleAddCategory('category')}
                disabled={addingCat || !newCatName.trim()}
                className="px-4 py-2 rounded-lg bg-white/10 text-white text-sm font-medium hover:bg-white/20 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {addingCat ? '...' : '+ Add'}
              </button>
            </div>
          </div>

          {/* Sections — admin-curated homepage placements, e.g. Featured Editorial */}
          <div>
            <label className="block text-white/70 text-sm font-medium mb-2">
              Sections <span className="text-white/30 font-normal">(homepage placement — optional)</span>
            </label>
            <div className="flex flex-wrap gap-2 mb-2">
              {sections.map(sec => (
                <span key={sec._id} className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => toggleArr('category', sec.slug)}
                  className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
                    form.category.includes(sec.slug)
                      ? 'bg-white text-black'
                      : 'bg-white/5 text-white/60 hover:bg-white/10 border border-white/10'
                  }`}
                >
                  {sec.name}
                </button>
                {/* The built-in homepage sections stay: the homepage and Home Sections tab rely on them */}
                {!['new-arrivals', 'sales', 'top-products', 'curated-for-you'].includes(sec.slug) && (
                  <button type="button" onClick={() => handleDeleteCategory(sec)} title={`Delete ${sec.name}`} aria-label={`Delete ${sec.name}`}
                    className="w-6 h-6 rounded-md text-white/30 hover:text-red-400 hover:bg-red-500/10 text-xs">✕</button>
                )}
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={newSectionName}
                onChange={e => setNewSectionName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), handleAddCategory('section'))}
                placeholder="New section name..."
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-colors"
              />
              <button
                type="button"
                onClick={() => handleAddCategory('section')}
                disabled={addingSection || !newSectionName.trim()}
                className="px-4 py-2 rounded-lg bg-white/10 text-white text-sm font-medium hover:bg-white/20 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {addingSection ? '...' : '+ Add'}
              </button>
            </div>
          </div>

          {/* Sizes */}
          <div>
            <label className="block text-white/70 text-sm font-medium mb-2">
              Is a size required?
            </label>
            <div className="flex gap-2 mb-3">
              {[[true, 'Yes, size required'], [false, 'No size needed']].map(([value, label]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setForm(p => ({ ...p, sizeRequired: value }))}
                  className={`px-3 py-1.5 rounded-lg text-sm transition-all ${
                    form.sizeRequired === value
                      ? 'bg-white text-black font-medium'
                      : 'bg-white/5 text-white/60 hover:bg-white/10 border border-white/10'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {form.sizeRequired && (<>
            <div className="flex flex-wrap gap-2 mb-2">
              {cleanSizes([...PRESET_SIZES, ...form.sizes]).map(s => (
                <button
                  key={s}
                  type="button"
                  onClick={() => toggleArr('sizes', s)}
                  className={`px-3 py-1.5 rounded-lg text-sm transition-all ${
                    form.sizes.includes(s)
                      ? 'bg-white text-black font-medium'
                      : 'bg-white/5 text-white/60 hover:bg-white/10 border border-white/10'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={customSize}
                onChange={e => setCustomSize(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addCustomSize())}
                placeholder="Custom sizes, e.g. 42, 43 or 7 1/4"
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-colors"
              />
              <button
                type="button"
                onClick={addCustomSize}
                disabled={!customSize.trim()}
                className="px-4 py-2 rounded-lg bg-white/10 text-white text-sm font-medium hover:bg-white/20 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                + Add
              </button>
            </div>
            </>)}
          </div>

          {/* Colors */}
          <div>
            <label className="block text-white/70 text-sm font-medium mb-2">
              Colors <span className="text-white/30 font-normal">(optional)</span>
            </label>
            <div className="flex flex-wrap gap-2 mb-2">
              {[...ALL_COLORS, ...form.colors.filter(c => !ALL_COLORS.includes(c))].map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => toggleArr('colors', c)}
                  className={`px-3 py-1.5 rounded-lg text-sm transition-all ${
                    form.colors.includes(c)
                      ? 'bg-white text-black font-medium'
                      : 'bg-white/5 text-white/60 hover:bg-white/10 border border-white/10'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={customColor}
                onChange={e => setCustomColor(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addCustomColor())}
                placeholder="New colors, e.g. Red, Olive Green"
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-colors"
              />
              <button
                type="button"
                onClick={addCustomColor}
                disabled={!customColor.trim()}
                className="px-4 py-2 rounded-lg bg-white/10 text-white text-sm font-medium hover:bg-white/20 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                + Add
              </button>
            </div>
          </div>

          {/* Tags */}
          <div>
            <label className="block text-white/70 text-sm font-medium mb-2">
              Tags <span className="text-white/30 font-normal">(comma separated)</span>
            </label>
            <input
              value={form.tags}
              onChange={e => setForm(p => ({ ...p, tags: e.target.value }))}
              placeholder="tops, tee, streetwear"
              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-white/30 focus:outline-none focus:border-white/30 transition-colors"
            />
          </div>

          {/* Limited quantity */}
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
            <div>
              <p className="text-white/70 text-sm font-medium">Limited quantity <span className="text-white/30 font-normal">(optional)</span></p>
              <p className="text-white/35 text-xs mt-0.5">Blank means 1 unit. Enter a higher number to sell more.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-white/50 text-xs mb-1">Units available</span>
                <input
                  type="number" min="0" step="1" inputMode="numeric"
                  value={form.stockQty}
                  onChange={e => setForm(p => ({ ...p, stockQty: e.target.value }))}
                  placeholder="1"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white placeholder-white/25 focus:outline-none focus:border-white/30"
                />
              </label>
              <label className="block">
                <span className="block text-white/50 text-xs mb-1">Max per order</span>
                <input
                  type="number" min="1" step="1" inputMode="numeric"
                  value={form.maxPerOrder}
                  onChange={e => setForm(p => ({ ...p, maxPerOrder: e.target.value }))}
                  placeholder="e.g. 2"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white placeholder-white/25 focus:outline-none focus:border-white/30"
                />
              </label>
            </div>
            <p className="text-white/30 text-[11px] leading-relaxed">
              The count goes down with each order and the product switches to Out of Stock when it reaches 0. Setting units to 0 sells it out now.
            </p>
          </div>

          {/* Build Your Fit */}
          <div>
            <label className="block text-white/70 text-sm font-medium mb-2">
              Build Your Fit <span className="text-white/30 font-normal">(pick one or more)</span>
            </label>
            <StudioTypePicker
              value={studioPick}
              onChange={(v) => { studioTouched.current = true; setStudioPick(v); }}
              auto={autoTemplate({ name: form.name, category: form.category, tags: form.tags.split(',').map(t => t.trim()) })}
            />
          </div>

          {/* Toggles */}
          <div className="flex flex-wrap gap-4">
            {[
              { key: 'isNew', label: '🆕 Mark as New' },
              { key: 'isSale', label: '🏷️ On Sale' },
              { key: 'inStock', label: '✅ In Stock' },
              { key: 'limitedEdition', label: '🔥 Limited Edition' },
            ].map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => setForm(p => ({ ...p, [key]: !p[key] }))}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm transition-all ${
                  form[key]
                    ? 'bg-white text-black font-medium'
                    : 'bg-white/5 text-white/50 border border-white/10 hover:bg-white/10'
                }`}
              >
                <span className={`w-4 h-4 rounded border flex items-center justify-center text-xs ${form[key] ? 'bg-black border-black' : 'border-current'}`}>
                  {form[key] && '✓'}
                </span>
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 p-6 border-t border-white/10 sticky bottom-0 bg-[#111]">
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl text-white/60 hover:text-white hover:bg-white/5 transition-all text-sm"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={saving}
            className="px-6 py-2.5 rounded-xl bg-white text-black font-semibold text-sm hover:bg-white/90 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {saving ? (
              <>
                <div className="w-4 h-4 border-2 border-black/30 border-t-black rounded-full animate-spin" />
                Saving...
              </>
            ) : (
              isEdit ? 'Save Changes' : 'Add Product'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}