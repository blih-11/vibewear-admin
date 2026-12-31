const BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

// ── Token helpers ─────────────────────────────────────────────────────────────
export const getAdminToken  = ()        => localStorage.getItem('vw_admin_token');
export const setAdminToken  = (token)   => localStorage.setItem('vw_admin_token', token);
export const clearAdminToken = ()       => localStorage.removeItem('vw_admin_token');

function adminHeaders(extra = {}) {
  const token = getAdminToken();
  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

// ── Admin auth ────────────────────────────────────────────────────────────────
export async function adminLogin(username, password) {
  const res = await fetch(`${BASE}/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return res.json();
}

export async function verifyAdminToken(token) {
  const res = await fetch(`${BASE}/admin/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  return res.json();
}

// ── Products ──────────────────────────────────────────────────────────────────
export async function fetchProducts(params = {}) {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${BASE}/products${qs ? '?' + qs : ''}`, { cache: 'no-store' });
  return res.json();
}

export async function createProduct(formData) {
  const res = await fetch(`${BASE}/products`, {
    method: 'POST',
    headers: adminHeaders(), // JWT — no Content-Type, let browser set multipart boundary
    body: formData,
  });
  return res.json();
}

export async function updateProduct(id, formData) {
  const res = await fetch(`${BASE}/products/${id}`, {
    method: 'PUT',
    headers: adminHeaders(),
    body: formData,
  });
  return res.json();
}

// Flip in/out of stock with a tiny JSON request (no form, no images).
export async function setProductStock(id, inStock) {
  const res = await fetch(`${BASE}/products/${id}/stock`, {
    method: 'PATCH',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ inStock }),
  });
  return res.json();
}

// Quick edit of the limited-quantity fields from the product list.
// stockQty: number (0+) or null (not tracked). maxPerOrder: number (1+) or null (no cap).
export async function setProductLimits(id, { stockQty, maxPerOrder }) {
  const res = await fetch(`${BASE}/products/${id}/limits`, {
    method: 'PATCH',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ stockQty, maxPerOrder }),
  });
  return res.json();
}

// Build Your Fit curation for one product: { enabled: true|false|null, template: 'hoodie'|null }
export async function setProductStudio(id, patch) {
  const res = await fetch(`${BASE}/products/${id}/studio`, {
    method: 'PATCH',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(patch),
  });
  return res.json();
}

export async function deleteProduct(id) {
  const res = await fetch(`${BASE}/products/${id}`, {
    method: 'DELETE',
    headers: adminHeaders(),
  });
  return res.json();
}

// ── Categories & Sections ─────────────────────────────────────────────────────
export async function fetchCategories(params = {}) {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${BASE}/categories${qs ? '?' + qs : ''}`);
  return res.json();
}

export async function createCategory(name, type = 'category') {
  const res = await fetch(`${BASE}/categories`, {
    method: 'POST',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ name, type }),
  });
  return res.json();
}

export async function deleteCategory(id) {
  const res = await fetch(`${BASE}/categories/${id}`, {
    method: 'DELETE',
    headers: adminHeaders(),
  });
  return res.json();
}

// ── Analytics ─────────────────────────────────────────────────────────────────
export async function fetchAnalytics() {
  const res = await fetch(`${BASE}/analytics/summary`, {
    headers: adminHeaders(),
  });
  return res.json();
}

export async function trackActivity(user) {
  if (!user) return;
  await fetch(`${BASE}/analytics/track`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uid: user.uid, email: user.email, name: user.displayName }),
  }).catch(() => {}); // silent fail — analytics should never break the app
}

export async function fetchUserHistory(params = {}) {
  const q = new URLSearchParams(params).toString();
  const res = await fetch(`${BASE}/analytics/users?${q}`, { headers: adminHeaders() });
  return res.json();
}

export async function fetchUserDetail(uid) {
  const res = await fetch(`${BASE}/analytics/users/${encodeURIComponent(uid)}`, { headers: adminHeaders() });
  return res.json();
}

// ── Instagram posts ───────────────────────────────────────────────────────────
export async function fetchInstagramPosts() {
  // ?all=true so hidden (inactive) posts still show up here to be toggled back on
  const res = await fetch(`${BASE}/instagram?all=true`);
  return res.json();
}

export async function createInstagramPost(url) {
  const res = await fetch(`${BASE}/instagram`, {
    method: 'POST',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ url }),
  });
  return res.json();
}

export async function updateInstagramPost(id, updates) {
  const res = await fetch(`${BASE}/instagram/${id}`, {
    method: 'PUT',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(updates),
  });
  return res.json();
}

export async function deleteInstagramPost(id) {
  const res = await fetch(`${BASE}/instagram/${id}`, {
    method: 'DELETE',
    headers: adminHeaders(),
  });
  return res.json();
}

// ── Orders ────────────────────────────────────────────────────────────────────
export async function lookupOrder(orderNumber) {
  const res = await fetch(`${BASE}/orders/lookup/${encodeURIComponent(orderNumber.trim())}`, {
    headers: adminHeaders(),
  });
  return res.json();
}

export async function fetchRecentOrders(limit = 50) {
  const res = await fetch(`${BASE}/orders/recent?limit=${limit}`, {
    headers: adminHeaders(),
  });
  return res.json();
}

export async function updateOrderStatus(id, status) {
  const res = await fetch(`${BASE}/orders/${id}`, {
    method: 'PUT',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ status }),
  });
  return res.json();
}
// For orders from countries with no set shipping price
export async function setOrderShipping(id, shipping) {
  const res = await fetch(`${BASE}/orders/${id}`, {
    method: 'PUT',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ shipping }),
  });
  return res.json();
}

// ── Fits (curated bundles of existing products) ───────────────────────────────
export async function fetchFits() {
  // ?all=true so hidden fits still show up here to be toggled back on
  const res = await fetch(`${BASE}/fits?all=true`, { cache: 'no-store' });
  return res.json();
}

export async function createFit(formData) {
  const res = await fetch(`${BASE}/fits`, { method: 'POST', headers: adminHeaders(), body: formData });
  return res.json();
}

export async function updateFit(id, formData) {
  const res = await fetch(`${BASE}/fits/${id}`, { method: 'PUT', headers: adminHeaders(), body: formData });
  return res.json();
}

export async function deleteFit(id) {
  const res = await fetch(`${BASE}/fits/${id}`, { method: 'DELETE', headers: adminHeaders() });
  return res.json();
}

// ── Shipping prices ───────────────────────────────────────────────────────────
export async function fetchShipping() {
  const res = await fetch(`${BASE}/shipping`);
  return res.json();
}

export async function saveShipping({ tiers, freeShippingThreshold }) {
  const res = await fetch(`${BASE}/shipping`, {
    method: 'PUT',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ tiers, freeShippingThreshold }),
  });
  return res.json();
}

// ── Shop the Look (a photo + the products in it) ────────────────────────────
export async function fetchLooks() {
  // ?all=true so hidden looks still show up here to be toggled back on
  const res = await fetch(`${BASE}/looks?all=true`, { cache: 'no-store' });
  return res.json();
}

export async function createLook(formData) {
  const res = await fetch(`${BASE}/looks`, { method: 'POST', headers: adminHeaders(), body: formData });
  return res.json();
}

export async function updateLook(id, formData) {
  const res = await fetch(`${BASE}/looks/${id}`, { method: 'PUT', headers: adminHeaders(), body: formData });
  return res.json();
}

export async function deleteLook(id) {
  const res = await fetch(`${BASE}/looks/${id}`, { method: 'DELETE', headers: adminHeaders() });
  return res.json();
}

// ── "All products" page order ───────────────────────────────────────────────
// area: 'main' (All Products) or a home section such as 'new-arrivals'
export async function shuffleShopOrder(area = 'main') {
  const res = await fetch(`${BASE}/shop-order`, { method: 'POST', headers: { ...adminHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ area }) });
  return res.json();
}

export async function unshuffleShopOrder(area) {
  const res = await fetch(`${BASE}/shop-order`, { method: 'DELETE', headers: { ...adminHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ area }) });
  return res.json();
}

export async function fetchShopOrder() {
  const res = await fetch(`${BASE}/shop-order`);
  return res.json();
}
