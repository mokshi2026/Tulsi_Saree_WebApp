/* Tulsi Saree storefront – single-page application talking to the Flask REST API */
(function () {
  'use strict';

  const app = document.getElementById('app');
  const state = { user: null, cartCount: 0 };

  // ------------------------------------------------------------------ helpers
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const inr = (n) => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const fmtDate = (iso) => new Date(iso.endsWith('Z') || iso.includes('+') ? iso : iso + 'Z')
    .toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const orderNo = (id) => 'TS' + String(id).padStart(6, '0');

  function toast(msg, isError) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => { t.className = 'toast'; }, 2600);
  }

  function loadSession() {
    try { state.user = JSON.parse(sessionStorage.getItem('ts_user')); } catch (e) { state.user = null; }
  }
  function saveSession(user) {
    state.user = user;
    try {
      if (user) sessionStorage.setItem('ts_user', JSON.stringify(user));
      else sessionStorage.removeItem('ts_user');
    } catch (e) { /* storage unavailable: keep in memory */ }
  }

  async function api(path, options = {}) {
    const headers = options.headers || {};
    if (!(options.body instanceof FormData) && options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(options.body);
    }
    if (state.user) headers.Authorization = 'Bearer ' + state.user.token;
    const res = await fetch(path, { ...options, headers });
    let data = null;
    try { data = await res.json(); } catch (e) { /* empty body */ }
    if (res.status === 401 && state.user) {
      saveSession(null);
      renderNav();
      location.hash = '#/login?next=' + encodeURIComponent(location.hash.slice(1));
    }
    if (!res.ok) throw new Error((data && data.error) || 'Something went wrong. Please try again.');
    return data;
  }

  function requireLogin() {
    if (!state.user) {
      location.hash = '#/login?next=' + encodeURIComponent(location.hash.slice(1));
      return false;
    }
    return true;
  }

  async function refreshCartCount() {
    if (!state.user) { state.cartCount = 0; renderNav(); return; }
    try {
      const cart = await api('/api/cart');
      state.cartCount = cart.items.reduce((a, i) => a + i.quantity, 0);
    } catch (e) { state.cartCount = 0; }
    renderNav();
  }

  function renderNav() {
    const nav = document.getElementById('nav');
    const u = state.user;
    nav.innerHTML = `
      <a href="#/shop">Shop</a>
      ${u ? '<a href="#/orders">My Orders</a>' : ''}
      ${u && u.is_admin ? '<a href="#/admin">Store Admin</a>' : ''}
      ${u ? `<a href="#" id="logoutLink" title="${esc(u.email)}">Sign out</a>` : '<a href="#/login">Sign in</a>'}
      <a href="#/cart" class="bag">
        <svg viewBox="0 0 24 24" width="20" height="20"><path d="M6 7h12l-1 13H7L6 7z" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M9 7a3 3 0 0 1 6 0" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>
        Bag ${state.cartCount ? `<span class="badge">${state.cartCount}</span>` : ''}
      </a>`;
    const lo = document.getElementById('logoutLink');
    if (lo) lo.addEventListener('click', (e) => {
      e.preventDefault();
      saveSession(null);
      state.cartCount = 0;
      renderNav();
      toast('You have been signed out');
      location.hash = '#/';
    });
  }

  function productCard(p) {
    const low = p.stock === 0 ? '<span class="stock-note">Sold out</span>'
      : p.stock <= 2 ? `<span class="stock-note">Only ${p.stock} left</span>` : '';
    return `
      <a class="card" href="#/product/${p.id}">
        <div class="card-img"><img src="${esc(p.image_url || '/images/logo.svg')}" alt="${esc(p.name)}" loading="lazy"></div>
        <div class="card-body">
          <div class="card-meta">${esc(p.weave)} · ${esc(p.fabric)}</div>
          <div class="card-title">${esc(p.name)}</div>
          ${low}
          <div class="price">${inr(p.price)}</div>
        </div>
      </a>`;
  }

  const loading = () => { app.innerHTML = '<div class="loading">Loading…</div>'; };

  // ------------------------------------------------------------------ pages
  async function pageHome() {
    loading();
    const products = await api('/api/products');
    const featured = products.filter((p) => p.fabric === 'Silk').slice(0, 4);
    const art = products.slice(0, 3).map((p) => `<img src="${esc(p.image_url)}" alt="">`).join('');
    app.innerHTML = `
      <section class="hero">
        <div class="hero-text">
          <div class="eyebrow">The Wedding & Festive Collection</div>
          <h1>Woven with tradition,<br>draped with grace.</h1>
          <p>Discover pure silk Kanchipuram, Banarasi brocades and handloom cottons, chosen piece by piece from master weavers across India.</p>
          <a class="btn" href="#/shop">Explore the Collection</a>
        </div>
        <div class="hero-art">${art}</div>
      </section>

      <div class="section-title"><h2>Shop by Occasion</h2></div>
      <div class="occasions">
        ${[['Wedding', 'Kanchipuram & Banarasi silks'], ['Festive', 'Soft silks for every celebration'], ['Party', 'Georgette, chiffon & Chanderi'], ['Daily wear', 'Breathable handloom cottons']]
          .map(([o, d]) => `<a class="occasion" href="#/shop?occasion=${encodeURIComponent(o)}"><div class="eyebrow" style="color:var(--gold)">Collection</div><h3>${o === 'Daily wear' ? 'Daily Wear' : o}</h3><p>${d}</p></a>`).join('')}
      </div>

      <div class="section-title"><h2>Signature Silks</h2><a href="#/shop?fabric=Silk">View all silk sarees →</a></div>
      <div class="grid">${featured.map(productCard).join('')}</div>

      <div class="assurance">
        <div><strong>Handpicked Weaves</strong><span>Every saree is selected from trusted weaving clusters.</span></div>
        <div><strong>Cash on Delivery</strong><span>Pay when your saree reaches your doorstep.</span></div>
        <div><strong>Pan-India Delivery</strong><span>Carefully packed and shipped across India.</span></div>
      </div>`;
  }

  async function pageShop(params) {
    loading();
    const [filters, products] = await Promise.all([
      api('/api/filters'),
      api('/api/products?' + new URLSearchParams([...params].filter(([, v]) => v)).toString()),
    ]);
    const sel = (field, label) => `
      <label for="f_${field}">${label}</label>
      <select id="f_${field}" data-field="${field}">
        <option value="">All</option>
        ${filters[field].map((v) => `<option ${(params.get(field) || '').toLowerCase() === v.toLowerCase() ? 'selected' : ''}>${esc(v)}</option>`).join('')}
      </select>`;
    const title = params.get('q') ? `Results for “${esc(params.get('q'))}”`
      : params.get('occasion') ? `${esc(params.get('occasion'))} Sarees`
      : params.get('fabric') ? `${esc(params.get('fabric'))} Sarees` : 'All Sarees';
    app.innerHTML = `
      <div class="shop">
        <aside class="filters">
          <h3>Refine</h3>
          ${sel('fabric', 'Fabric')}
          ${sel('weave', 'Weave')}
          ${sel('occasion', 'Occasion')}
          ${sel('colour', 'Colour')}
          <label for="f_max_price">Maximum price (₹)</label>
          <input id="f_max_price" type="number" min="0" step="500" value="${esc(params.get('max_price') || '')}" placeholder="Any">
          <div class="actions">
            <button class="btn small" id="applyFilters">Apply</button>
            <button class="btn small outline" id="clearFilters">Clear</button>
          </div>
        </aside>
        <section>
          <div class="toolbar">
            <div><h1>${title}</h1><div class="count">${products.length} saree${products.length === 1 ? '' : 's'}</div></div>
            <select id="sort" aria-label="Sort">
              <option value="">Sort: Featured</option>
              <option value="price_asc" ${params.get('sort') === 'price_asc' ? 'selected' : ''}>Price: Low to High</option>
              <option value="price_desc" ${params.get('sort') === 'price_desc' ? 'selected' : ''}>Price: High to Low</option>
            </select>
          </div>
          ${products.length ? `<div class="grid">${products.map(productCard).join('')}</div>`
            : '<div class="empty"><h2>No sarees match your selection</h2><p>Try removing a filter or increasing the price limit.</p></div>'}
        </section>
      </div>`;
    const go = () => {
      const p = new URLSearchParams();
      if (params.get('q')) p.set('q', params.get('q'));
      app.querySelectorAll('[data-field]').forEach((s) => { if (s.value) p.set(s.dataset.field, s.value); });
      const mp = document.getElementById('f_max_price').value;
      if (mp) p.set('max_price', mp);
      const sort = document.getElementById('sort').value;
      if (sort) p.set('sort', sort);
      location.hash = '#/shop?' + p.toString();
    };
    document.getElementById('applyFilters').onclick = go;
    document.getElementById('sort').onchange = go;
    document.getElementById('clearFilters').onclick = () => { location.hash = '#/shop'; };
  }

  async function pageProduct(id) {
    loading();
    let p;
    try { p = await api('/api/products/' + id); } catch (e) {
      app.innerHTML = '<div class="empty"><h2>Saree not found</h2><p><a class="btn" href="#/shop">Back to shop</a></p></div>';
      return;
    }
    const soldOut = p.stock === 0;
    app.innerHTML = `
      <div class="breadcrumb"><a href="#/">Home</a> / <a href="#/shop">Sarees</a> / <a href="#/shop?weave=${encodeURIComponent(p.weave)}">${esc(p.weave)}</a></div>
      <div class="detail">
        <div class="detail-img"><img src="${esc(p.image_url || '/images/logo.svg')}" alt="${esc(p.name)}"></div>
        <div>
          <div class="card-meta">${esc(p.weave)} · ${esc(p.fabric)}</div>
          <h1>${esc(p.name)}</h1>
          <div class="price">${inr(p.price)}</div>
          <div class="tax">Inclusive of all taxes</div>
          <p>${esc(p.description)}</p>
          <table class="specs">
            <tr><td>Fabric</td><td>${esc(p.fabric)}</td></tr>
            <tr><td>Weave</td><td>${esc(p.weave)}</td></tr>
            <tr><td>Occasion</td><td>${esc(p.occasion)}</td></tr>
            <tr><td>Colour</td><td>${esc(p.colour)}</td></tr>
            <tr><td>Blouse piece</td><td>${p.blouse_included ? 'Included (unstitched)' : 'Not included'}</td></tr>
            <tr><td>Availability</td><td>${soldOut ? '<span class="stock-note">Sold out</span>' : p.stock <= 2 ? `<span class="stock-note">Only ${p.stock} left</span>` : '<span class="stock-note ok">In stock</span>'}</td></tr>
          </table>
          <div class="qty-row">
            <div class="qty"><button id="minus" aria-label="Decrease">−</button><input id="qty" type="number" value="1" min="1" max="${p.stock}" aria-label="Quantity"><button id="plus" aria-label="Increase">+</button></div>
            <button class="btn" id="addBtn" ${soldOut ? 'disabled' : ''}>${soldOut ? 'Sold Out' : 'Add to Bag'}</button>
          </div>
          <div class="tax">Payment: Cash on Delivery</div>
        </div>
      </div>`;
    const q = document.getElementById('qty');
    const clamp = (v) => Math.max(1, Math.min(p.stock || 1, v));
    document.getElementById('minus').onclick = () => { q.value = clamp(+q.value - 1); };
    document.getElementById('plus').onclick = () => { q.value = clamp(+q.value + 1); };
    document.getElementById('addBtn').onclick = async () => {
      if (!requireLogin()) return;
      try {
        await api('/api/cart', { method: 'POST', body: { product_id: p.id, quantity: clamp(+q.value) } });
        toast('Added to your bag');
        refreshCartCount();
      } catch (e) { toast(e.message, true); }
    };
  }

  async function pageCart() {
    if (!requireLogin()) return;
    loading();
    const cart = await api('/api/cart');
    if (!cart.items.length) {
      app.innerHTML = '<div class="empty"><h2>Your bag is empty</h2><p>Browse our collection and add the sarees you love.</p><a class="btn" href="#/shop">Continue Shopping</a></div>';
      return;
    }
    app.innerHTML = `
      <h1>Shopping Bag</h1>
      <div class="two-col">
        <div class="panel">
          ${cart.items.map((i) => `
            <div class="cart-line">
              <a href="#/product/${i.product.id}"><img src="${esc(i.product.image_url)}" alt=""></a>
              <div>
                <div class="name">${esc(i.product.name)}</div>
                <div class="sub">${esc(i.product.fabric)} · ${esc(i.product.colour)} · Qty ${i.quantity}</div>
                <button class="link-btn" data-remove="${i.id}">Remove</button>
              </div>
              <div class="price">${inr(i.product.price * i.quantity)}</div>
            </div>`).join('')}
        </div>
        <div class="panel">
          <h3 style="margin-top:0">Order Summary</h3>
          <div class="summary-row"><span>Items</span><span>${cart.items.reduce((a, i) => a + i.quantity, 0)}</span></div>
          <div class="summary-row"><span>Subtotal</span><span>${inr(cart.total)}</span></div>
          <div class="summary-row"><span>Shipping</span><span>Free</span></div>
          <div class="summary-row total"><span>Total</span><span>${inr(cart.total)}</span></div>
          <a class="btn block" style="margin-top:16px" href="#/checkout">Proceed to Checkout</a>
        </div>
      </div>`;
    app.querySelectorAll('[data-remove]').forEach((b) => {
      b.onclick = async () => {
        await api('/api/cart/' + b.dataset.remove, { method: 'DELETE' });
        toast('Removed from your bag');
        refreshCartCount();
        pageCart();
      };
    });
  }

  async function pageCheckout() {
    if (!requireLogin()) return;
    loading();
    const cart = await api('/api/cart');
    if (!cart.items.length) { location.hash = '#/cart'; return; }
    app.innerHTML = `
      <h1>Checkout</h1>
      <div class="two-col">
        <form class="panel" id="checkoutForm">
          <h3 style="margin-top:0">Delivery Address</h3>
          <div class="form-row">
            <div><label for="c_name">Full name</label><input id="c_name" required value="${esc(state.user.name)}"></div>
            <div><label for="c_phone">Mobile number</label><input id="c_phone" required pattern="[0-9]{10}" maxlength="10" placeholder="10-digit mobile number"></div>
          </div>
          <label for="c_addr">Address</label>
          <textarea id="c_addr" rows="3" required placeholder="House no., street, area"></textarea>
          <div class="form-row">
            <div><label for="c_city">City</label><input id="c_city" required></div>
            <div><label for="c_pin">PIN code</label><input id="c_pin" required pattern="[0-9]{6}" maxlength="6"></div>
          </div>
          <h3>Payment Method</h3>
          <label class="pay-option"><input type="radio" checked name="pay"> <span><strong>Cash on Delivery</strong><br><span class="sub" style="color:var(--muted);font-size:13px">Pay in cash or UPI when your order is delivered</span></span></label>
          <div class="error" id="c_err"></div>
          <button class="btn block" id="placeBtn" style="margin-top:8px">Place Order · ${inr(cart.total)}</button>
        </form>
        <div class="panel">
          <h3 style="margin-top:0">Your Order</h3>
          ${cart.items.map((i) => `<div class="summary-row"><span>${esc(i.product.name)} × ${i.quantity}</span><span>${inr(i.product.price * i.quantity)}</span></div>`).join('')}
          <div class="summary-row"><span>Shipping</span><span>Free</span></div>
          <div class="summary-row total"><span>Total</span><span>${inr(cart.total)}</span></div>
        </div>
      </div>`;
    document.getElementById('checkoutForm').onsubmit = async (e) => {
      e.preventDefault();
      const btn = document.getElementById('placeBtn');
      btn.disabled = true;
      const v = (id) => document.getElementById(id).value.trim();
      try {
        const res = await api('/api/orders', {
          method: 'POST',
          body: { name: v('c_name'), phone: v('c_phone'), address: `${v('c_addr')}, ${v('c_city')} – ${v('c_pin')}` },
        });
        refreshCartCount();
        app.innerHTML = `
          <div class="panel success-box">
            <div class="tick">✓</div>
            <h1>Thank you for your order</h1>
            <p>Your order <strong>${orderNo(res.order_id)}</strong> of <strong>${inr(res.total)}</strong> has been placed successfully.<br>Payment will be collected on delivery.</p>
            <a class="btn" href="#/orders">View My Orders</a> &nbsp; <a class="btn outline" href="#/shop">Continue Shopping</a>
          </div>`;
      } catch (err) {
        document.getElementById('c_err').textContent = err.message;
        btn.disabled = false;
      }
    };
  }

  function orderCard(o, admin) {
    return `
      <div class="panel order">
        <div class="order-head">
          <div><strong>Order ${orderNo(o.id)}</strong><div class="muted">${fmtDate(o.created_at)}${admin ? ' · ' + esc(o.customer) : ''}</div></div>
          <div style="text-align:right"><span class="status ${o.status}">${o.status}</span><div class="price" style="padding-top:4px">${inr(o.total)}</div></div>
        </div>
        ${o.items.map((it) => `<div class="cart-line" style="grid-template-columns:56px 1fr auto"><img src="${esc(it.image_url)}" alt="" style="width:56px"><div><div class="name" style="font-size:16px">${esc(it.name)}</div><div class="sub">Qty ${it.quantity} × ${inr(it.unit_price)}</div></div><div>${inr(it.quantity * it.unit_price)}</div></div>`).join('')}
        <div class="sub" style="color:var(--muted);font-size:13px;margin-top:8px">Deliver to: ${esc(o.shipping_name)}, ${esc(o.shipping_address)} · ${esc(o.shipping_phone)} · ${esc(o.payment_method)}</div>
      </div>`;
  }

  async function pageOrders() {
    if (!requireLogin()) return;
    loading();
    const orders = await api('/api/orders');
    app.innerHTML = `<h1>My Orders</h1>` + (orders.length ? orders.map((o) => orderCard(o)).join('')
      : '<div class="empty"><h2>No orders yet</h2><p>When you place an order, it will appear here.</p><a class="btn" href="#/shop">Start Shopping</a></div>');
  }

  function pageAuth(mode, params) {
    const isLogin = mode === 'login';
    const next = params.get('next') || '/';
    app.innerHTML = `
      <div class="auth panel">
        <h1>${isLogin ? 'Sign in' : 'Create your account'}</h1>
        <form id="authForm">
          ${isLogin ? '' : '<label for="a_name">Full name</label><input id="a_name" required autocomplete="name">'}
          <label for="a_email">Email address</label><input id="a_email" type="email" required autocomplete="email">
          <label for="a_pass">Password</label><input id="a_pass" type="password" required minlength="${isLogin ? 1 : 8}" autocomplete="${isLogin ? 'current-password' : 'new-password'}">
          <div class="error" id="a_err"></div>
          <button class="btn block">${isLogin ? 'Sign in' : 'Create account'}</button>
        </form>
        <div class="switch">${isLogin ? `New to Tulsi Saree? <a class="link-btn" href="#/register?next=${encodeURIComponent(next)}">Create an account</a>`
          : `Already have an account? <a class="link-btn" href="#/login?next=${encodeURIComponent(next)}">Sign in</a>`}</div>
      </div>`;
    document.getElementById('authForm').onsubmit = async (e) => {
      e.preventDefault();
      const email = document.getElementById('a_email').value;
      const password = document.getElementById('a_pass').value;
      try {
        if (!isLogin) await api('/api/register', { method: 'POST', body: { name: document.getElementById('a_name').value, email, password } });
        const res = await api('/api/login', { method: 'POST', body: { email, password } });
        saveSession(res);
        toast(`Welcome, ${res.name}`);
        await refreshCartCount();
        location.hash = '#' + next;
      } catch (err) { document.getElementById('a_err').textContent = err.message; }
    };
  }

  // ------------------------------------------------------------------ admin
  async function pageAdmin(params) {
    if (!requireLogin()) return;
    if (!state.user.is_admin) { app.innerHTML = '<div class="empty"><h2>Access restricted</h2><p>This area is for store administrators.</p></div>'; return; }
    const tab = params.get('tab') || 'orders';
    loading();
    const [orders, products] = await Promise.all([api('/api/admin/orders'), api('/api/products')]);
    const revenue = orders.filter((o) => o.status !== 'CANCELLED').reduce((a, o) => a + o.total, 0);
    const pending = orders.filter((o) => ['PLACED', 'CONFIRMED'].includes(o.status)).length;
    const low = products.filter((p) => p.stock <= 2).length;
    app.innerHTML = `
      <h1>Store Administration</h1>
      <div class="stats">
        <div class="stat"><span>Total orders</span><strong>${orders.length}</strong></div>
        <div class="stat"><span>Revenue</span><strong>${inr(revenue)}</strong></div>
        <div class="stat"><span>To be shipped</span><strong>${pending}</strong></div>
        <div class="stat"><span>Low stock sarees</span><strong>${low}</strong></div>
      </div>
      <div class="tabs">
        ${[['orders', 'Orders'], ['inventory', 'Inventory'], ['add', 'Add New Saree']].map(([k, l]) => `<button class="${tab === k ? 'active' : ''}" data-tab="${k}">${l}</button>`).join('')}
      </div>
      <div id="adminBody"></div>`;
    app.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { location.hash = '#/admin?tab=' + b.dataset.tab; }; });
    const body = document.getElementById('adminBody');

    if (tab === 'orders') {
      body.innerHTML = orders.length ? `
        <div class="table-wrap"><table class="data">
          <tr><th>Order</th><th>Date</th><th>Customer</th><th>Items</th><th>Total</th><th>Delivery</th><th>Status</th></tr>
          ${orders.map((o) => `<tr>
            <td><strong>${orderNo(o.id)}</strong></td><td>${fmtDate(o.created_at)}</td><td>${esc(o.customer)}</td>
            <td>${o.items.map((i) => `${esc(i.name)} × ${i.quantity}`).join('<br>')}</td><td>${inr(o.total)}</td>
            <td style="max-width:220px;font-size:13px">${esc(o.shipping_name)}<br>${esc(o.shipping_address)}<br>${esc(o.shipping_phone)}</td>
            <td><select data-order="${o.id}">${['PLACED', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'].map((s) => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
          </tr>`).join('')}
        </table></div>` : '<div class="empty"><h2>No orders yet</h2><p>New customer orders will appear here.</p></div>';
      body.querySelectorAll('[data-order]').forEach((s) => {
        s.onchange = async () => {
          try { await api('/api/admin/orders/' + s.dataset.order, { method: 'PATCH', body: { status: s.value } }); toast('Order status updated'); }
          catch (e) { toast(e.message, true); }
        };
      });
    }

    if (tab === 'inventory') {
      body.innerHTML = `
        <div class="table-wrap"><table class="data">
          <tr><th></th><th>Saree</th><th>Fabric / Weave</th><th>Price (₹)</th><th>Stock</th><th></th></tr>
          ${products.map((p) => `<tr>
            <td><img src="${esc(p.image_url)}" alt=""></td>
            <td><strong>${esc(p.name)}</strong><br><span style="color:var(--muted);font-size:12.5px">${esc(p.occasion)} · ${esc(p.colour)}</span></td>
            <td>${esc(p.fabric)} / ${esc(p.weave)}</td>
            <td><input type="number" min="0" step="50" value="${p.price}" data-price="${p.id}" style="width:110px"></td>
            <td><input type="number" min="0" value="${p.stock}" data-stock="${p.id}" style="width:80px"></td>
            <td><button class="btn small" data-save="${p.id}">Save</button></td>
          </tr>`).join('')}
        </table></div>`;
      body.querySelectorAll('[data-save]').forEach((b) => {
        b.onclick = async () => {
          const id = b.dataset.save;
          try {
            await api('/api/products/' + id, { method: 'PATCH', body: {
              price: Number(body.querySelector(`[data-price="${id}"]`).value),
              stock: Number(body.querySelector(`[data-stock="${id}"]`).value) } });
            toast('Saree updated');
          } catch (e) { toast(e.message, true); }
        };
      });
    }

    if (tab === 'add') {
      const opts = (list) => list.map((v) => `<option>${v}</option>`).join('');
      body.innerHTML = `
        <form class="panel" id="addForm" style="max-width:760px">
          <label for="n_name">Saree name</label><input id="n_name" required placeholder="e.g. Kanchipuram Pure Silk Saree – Peacock Border">
          <label for="n_desc">Description</label><textarea id="n_desc" rows="3"></textarea>
          <div class="form-row">
            <div><label for="n_price">Price (₹)</label><input id="n_price" type="number" min="1" required></div>
            <div><label for="n_stock">Stock (pieces)</label><input id="n_stock" type="number" min="0" value="1" required></div>
          </div>
          <div class="form-row">
            <div><label for="n_fabric">Fabric</label><select id="n_fabric">${opts(['Silk', 'Cotton', 'Silk Cotton', 'Georgette', 'Chiffon', 'Linen', 'Crepe'])}</select></div>
            <div><label for="n_weave">Weave</label><input id="n_weave" required placeholder="e.g. Kanchipuram"></div>
          </div>
          <div class="form-row">
            <div><label for="n_occ">Occasion</label><select id="n_occ">${opts(['Wedding', 'Festive', 'Party', 'Daily wear'])}</select></div>
            <div><label for="n_colour">Colour</label><input id="n_colour" required placeholder="e.g. Maroon"></div>
          </div>
          <label><input type="checkbox" id="n_blouse" checked style="width:auto"> Blouse piece included</label>
          <label for="n_img">Saree image</label><input id="n_img" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml">
          <img id="n_prev" class="preview" alt="" hidden>
          <div class="error" id="n_err"></div>
          <button class="btn">Add Saree to Catalogue</button>
        </form>`;
      const img = document.getElementById('n_img');
      img.onchange = () => {
        const prev = document.getElementById('n_prev');
        if (img.files[0]) { prev.src = URL.createObjectURL(img.files[0]); prev.hidden = false; }
      };
      document.getElementById('addForm').onsubmit = async (e) => {
        e.preventDefault();
        const v = (id) => document.getElementById(id).value.trim();
        try {
          let image_url = '';
          if (img.files[0]) {
            const fd = new FormData();
            fd.append('image', img.files[0]);
            image_url = (await api('/api/products/image', { method: 'POST', body: fd })).image_url;
          }
          const p = await api('/api/products', { method: 'POST', body: {
            name: v('n_name'), description: v('n_desc'), price: Number(v('n_price')), stock: Number(v('n_stock')),
            fabric: v('n_fabric'), weave: v('n_weave'), occasion: v('n_occ'), colour: v('n_colour'),
            blouse_included: document.getElementById('n_blouse').checked, image_url } });
          toast('Saree added to the catalogue');
          location.hash = '#/product/' + p.id;
        } catch (err) { document.getElementById('n_err').textContent = err.message; }
      };
    }
  }

  // ------------------------------------------------------------------ router
  async function router() {
    const hash = location.hash.slice(1) || '/';
    const [path, query] = hash.split('?');
    const params = new URLSearchParams(query || '');
    const parts = path.split('/').filter(Boolean);
    window.scrollTo(0, 0);
    try {
      if (!parts.length) await pageHome();
      else if (parts[0] === 'shop') await pageShop(params);
      else if (parts[0] === 'product' && parts[1]) await pageProduct(parts[1]);
      else if (parts[0] === 'cart') await pageCart();
      else if (parts[0] === 'checkout') await pageCheckout();
      else if (parts[0] === 'orders') await pageOrders();
      else if (parts[0] === 'login') pageAuth('login', params);
      else if (parts[0] === 'register') pageAuth('register', params);
      else if (parts[0] === 'admin') await pageAdmin(params);
      else app.innerHTML = '<div class="empty"><h2>Page not found</h2><a class="btn" href="#/">Go to Home</a></div>';
    } catch (e) {
      app.innerHTML = `<div class="empty"><h2>Unable to load this page</h2><p>${esc(e.message)}</p><a class="btn" href="#/">Go to Home</a></div>`;
    }
  }

  document.getElementById('searchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = document.getElementById('searchInput').value.trim();
    location.hash = '#/shop' + (q ? '?q=' + encodeURIComponent(q) : '');
  });
  document.getElementById('year').textContent = new Date().getFullYear();
  window.addEventListener('hashchange', router);

  loadSession();
  renderNav();
  refreshCartCount();
  router();
})();
