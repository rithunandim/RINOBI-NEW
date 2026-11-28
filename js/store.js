// ============================================================
//  js/store.js — RINOBI Storefront Logic
//  Futuristic UI • 100% Cash on Delivery (COD) • Shareable Links
// ============================================================

import { db } from "../firebase-config.js";
import {
  collection,
  onSnapshot,
  addDoc,
  serverTimestamp,
  query,
  orderBy
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ---- DOM References ----
const productsGrid        = document.getElementById("productsGrid");
const categoryFilter      = document.getElementById("categoryFilter");
const searchInput         = document.getElementById("productSearchInput");
const cartToggleBtn       = document.getElementById("cartToggleBtn");
const cartSidebar         = document.getElementById("cartSidebar");
const closeCartBtn        = document.getElementById("closeCartBtn");
const cartOverlay         = document.getElementById("cartOverlay");
const cartItems           = document.getElementById("cartItems");
const cartFooter          = document.getElementById("cartFooter");
const cartCountEl         = document.getElementById("cartCount");
const cartTotalEl         = document.getElementById("cartTotal");
const cartCheckoutBtn     = document.getElementById("cartCheckoutBtn");
const toastEl             = document.getElementById("toast");

// Multi-item Checkout Modal
const checkoutModal       = document.getElementById("checkoutModal");
const closeModalBtn       = document.getElementById("closeModalBtn");
const checkoutForm        = document.getElementById("checkoutForm");
const orderSummaryList    = document.getElementById("orderSummaryList");
const orderSummaryTotal   = document.getElementById("orderSummaryTotal");
const placeOrderBtn       = document.getElementById("placeOrderBtn");

// Quick 1-Click COD Order Modal
const quickOrderModal     = document.getElementById("quickOrderModal");
const closeQuickOrderBtn  = document.getElementById("closeQuickOrderBtn");
const quickOrderForm      = document.getElementById("quickOrderForm");
const qoProductPreview    = document.getElementById("quickOrderProductPreview");
const qoTotalAmountEl     = document.getElementById("quickOrderTotalAmount");
const qoQtyInput          = document.getElementById("qoQuantity");
const qoQtyDec            = document.getElementById("qoQtyDec");
const qoQtyInc            = document.getElementById("qoQtyInc");
const qoSubmitBtn         = document.getElementById("qoSubmitBtn");

// Success Confirmation Modal
const orderSuccessModal   = document.getElementById("orderSuccessModal");
const closeSuccessModalBtn= document.getElementById("closeSuccessModalBtn");
const receiptOrderId      = document.getElementById("receiptOrderId");
const receiptTotalAmount  = document.getElementById("receiptTotalAmount");
const receiptCustomerInfo = document.getElementById("receiptCustomerInfo");

// Return Request Modal
const returnModal         = document.getElementById("returnModal");
const closeReturnModalBtn = document.getElementById("closeReturnModalBtn");
const returnOrderForm     = document.getElementById("returnOrderForm");
const openReturnNavBtn    = document.getElementById("openReturnNavBtn");
const openReturnHeaderBtn = document.getElementById("openReturnHeaderBtn");
const openReturnFooterBtn = document.getElementById("openReturnFooterBtn");
const retSubmitBtn        = document.getElementById("retSubmitBtn");

// ---- State Management ----
let allProducts        = [];            // Real-time synced from Firestore
let activeCategory     = "all";
let currentSearchTerm  = "";
let cart               = loadCart();    // Persisted in localStorage
let selectedQoProduct  = null;          // Product selected for Quick COD Order
let quickOrderQty      = 1;
let deepLinkHandled    = false;

// ============================================================
//  TOAST NOTIFICATIONS
// ============================================================
function showToast(message, type = "success", duration = 3200) {
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.className   = `toast show ${type}`;
  setTimeout(() => {
    toastEl.className = "toast";
  }, duration);
}

// ============================================================
//  CURRENCY FORMATTER (Indian Rupee ₹)
// ============================================================
function formatINR(amount) {
  return "₹" + Number(amount || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

// ============================================================
//  LOCALSTORAGE CART SYSTEM
// ============================================================
function loadCart() {
  try {
    return JSON.parse(localStorage.getItem("rinobi_cart")) || [];
  } catch {
    return [];
  }
}

function saveCart() {
  localStorage.setItem("rinobi_cart", JSON.stringify(cart));
}

function getCartCount() {
  return cart.reduce((sum, item) => sum + item.quantity, 0);
}

function getCartTotal() {
  return cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

function addToCart(product) {
  const existing = cart.find(i => i.id === product.id);
  if (existing) {
    existing.quantity += 1;
  } else {
    cart.push({
      id:       product.id,
      name:     product.name,
      price:    Number(product.price),
      imageUrl: product.imageUrl || "",
      quantity: 1
    });
  }
  saveCart();
  updateCartUI();
  showToast(`✓ Added "${product.name}" to your bag`, "success");
}

function updateCartQty(productId, delta) {
  const item = cart.find(i => i.id === productId);
  if (!item) return;
  item.quantity += delta;
  if (item.quantity <= 0) {
    cart = cart.filter(i => i.id !== productId);
  }
  saveCart();
  updateCartUI();
}

function removeFromCart(productId) {
  cart = cart.filter(i => i.id !== productId);
  saveCart();
  updateCartUI();
}

function updateCartUI() {
  const count = getCartCount();
  cartCountEl.textContent = count;

  if (cart.length === 0) {
    cartItems.innerHTML = `
      <div class="empty-cart-state">
        <span class="empty-icon">🛍️</span>
        <p>Your bag is empty.</p>
        <a href="#products" class="btn btn--outline btn--sm" id="emptyCartBrowseBtn">Browse Drops</a>
      </div>
    `;
    const browseBtn = document.getElementById("emptyCartBrowseBtn");
    if (browseBtn) browseBtn.addEventListener("click", closeCart);
    cartFooter.classList.add("hidden");
    return;
  }

  cartFooter.classList.remove("hidden");

  cartItems.innerHTML = cart.map(item => `
    <div class="cart-item" data-id="${item.id}">
      ${item.imageUrl
        ? `<img class="cart-item__img" src="${item.imageUrl}" alt="${item.name}" onerror="this.src='logo.png'" />`
        : `<img class="cart-item__img" src="logo.png" alt="RINOBI" />`}
      <div class="cart-item__info">
        <div class="cart-item__name">${item.name}</div>
        <div class="cart-item__price">${formatINR(item.price)}</div>
      </div>
      <div class="cart-item__controls">
        <div class="cart-qty-ctrl">
          <button data-action="dec" data-id="${item.id}" aria-label="Decrease quantity">−</button>
          <span>${item.quantity}</span>
          <button data-action="inc" data-id="${item.id}" aria-label="Increase quantity">+</button>
        </div>
        <button class="btn-icon" data-action="del" data-id="${item.id}" aria-label="Remove item">🗑️</button>
      </div>
    </div>
  `).join("");

  cartTotalEl.textContent = formatINR(getCartTotal());
}

// Cart Event Delegation
cartItems.addEventListener("click", e => {
  const btn = e.target.closest("[data-action]");
  if (!btn) return;
  const id     = btn.dataset.id;
  const action = btn.dataset.action;
  if (action === "inc") updateCartQty(id, 1);
  if (action === "dec") updateCartQty(id, -1);
  if (action === "del") removeFromCart(id);
});

// Cart Drawer open/close
function openCart() {
  cartSidebar.classList.add("open");
  cartOverlay.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeCart() {
  cartSidebar.classList.remove("open");
  cartOverlay.classList.add("hidden");
  document.body.style.overflow = "";
}

cartToggleBtn.addEventListener("click", openCart);
closeCartBtn.addEventListener("click", closeCart);
cartOverlay.addEventListener("click", closeCart);

// ============================================================
//  SHAREABLE PRODUCT LINKS (Distinct URLs & 1-Click Sharing)
// ============================================================
/**
 * Generates and copies a direct link for a product.
 * Supports web share API on mobile or clipboard copy.
 */
function shareProductLink(product) {
  const url = new URL(window.location.href);
  url.searchParams.set("product", product.id);
  const shareUrl = url.toString();

  if (navigator.share) {
    navigator.share({
      title: `RINOBI — ${product.name}`,
      text: `Order ${product.name} on Cash on Delivery with zero upfront payment on RINOBI!`,
      url: shareUrl
    }).catch(() => copyToClipboard(shareUrl));
  } else {
    copyToClipboard(shareUrl);
  }
}

function copyToClipboard(text) {
  navigator.clipboard.writeText(text).then(() => {
    showToast("🔗 Product link copied! Share anywhere.", "success", 4000);
  }).catch(() => {
    prompt("Copy this direct product link:", text);
  });
}

/**
 * Checks URL for `?product=ID` and auto-opens Quick COD Checkout
 */
function handleDeepLink() {
  if (deepLinkHandled || allProducts.length === 0) return;
  const params = new URLSearchParams(window.location.search);
  const targetId = params.get("product") || (window.location.hash.startsWith("#product-") ? window.location.hash.replace("#product-", "") : null);

  if (targetId) {
    const product = allProducts.find(p => p.id === targetId);
    if (product) {
      deepLinkHandled = true;
      // Scroll to products
      const targetCard = document.querySelector(`.product-card[data-id="${product.id}"]`);
      if (targetCard) {
        targetCard.scrollIntoView({ behavior: "smooth", block: "center" });
        targetCard.style.borderColor = "var(--accent-cyan)";
      }
      // Open Quick COD checkout directly!
      setTimeout(() => {
        openQuickOrderModal(product);
      }, 500);
    }
  }
}

// ============================================================
//  QUICK 1-CLICK COD ORDER FLOW
// ============================================================
function openQuickOrderModal(product) {
  selectedQoProduct = product;
  quickOrderQty     = 1;
  qoQtyInput.value  = 1;

  const photos = Array.isArray(product.images) && product.images.length > 0
    ? product.images
    : (product.imageUrl ? [product.imageUrl] : []);

  const mainPhoto = photos[0] || "logo.png";

  // Render product preview with multi-photo gallery
  qoProductPreview.innerHTML = `
    <div class="qo-product-top">
      <div class="qo-main-thumb-wrap">
        <img id="qoMainImg" src="${mainPhoto}" alt="${product.name}" onerror="this.src='logo.png'" />
      </div>
      <div class="qo-info">
        <h4>${product.name}</h4>
        <div class="qo-price">${formatINR(product.price)}</div>
        <small style="color:var(--text-muted);">${product.category || "Official RINOBI Drop"}</small>
      </div>
    </div>

    ${photos.length > 1 ? `
      <div class="qo-gallery-strip" id="qoGalleryStrip">
        ${photos.map((src, i) => `
          <button type="button" class="qo-thumb-btn ${i === 0 ? "active" : ""}" data-src="${src}" aria-label="Photo ${i + 1}">
            <img src="${src}" alt="Thumb ${i + 1}" onerror="this.src='logo.png'" />
          </button>
        `).join("")}
      </div>
    ` : ""}
  `;

  // Handle gallery thumbnail clicks
  const galleryStrip = document.getElementById("qoGalleryStrip");
  if (galleryStrip) {
    galleryStrip.addEventListener("click", e => {
      const btn = e.target.closest(".qo-thumb-btn");
      if (!btn) return;
      galleryStrip.querySelectorAll(".qo-thumb-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      const mainImg = document.getElementById("qoMainImg");
      if (mainImg) mainImg.src = btn.dataset.src;
    });
  }

  updateQuickOrderTotal();
  quickOrderModal.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeQuickOrderModal() {
  quickOrderModal.classList.add("hidden");
  quickOrderForm.reset();
  clearFormErrors();
  document.body.style.overflow = "";
}

function updateQuickOrderTotal() {
  if (!selectedQoProduct) return;
  const total = Number(selectedQoProduct.price) * quickOrderQty;
  qoTotalAmountEl.textContent = Number(total).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

qoQtyDec.addEventListener("click", () => {
  if (quickOrderQty > 1) {
    quickOrderQty -= 1;
    qoQtyInput.value = quickOrderQty;
    updateQuickOrderTotal();
  }
});

qoQtyInc.addEventListener("click", () => {
  if (quickOrderQty < 10) {
    quickOrderQty += 1;
    qoQtyInput.value = quickOrderQty;
    updateQuickOrderTotal();
  }
});

closeQuickOrderBtn.addEventListener("click", closeQuickOrderModal);
quickOrderModal.addEventListener("click", e => {
  if (e.target === quickOrderModal) closeQuickOrderModal();
});

// Quick COD Form Submission
quickOrderForm.addEventListener("submit", async e => {
  e.preventDefault();
  clearFormErrors();

  const name    = document.getElementById("qoName").value.trim();
  const phone   = document.getElementById("qoPhone").value.trim();
  const address = document.getElementById("qoAddress").value.trim();
  const pincode = document.getElementById("qoPincode").value.trim();
  const notes   = document.getElementById("qoNotes").value.trim();

  let valid = true;
  if (!name)    { markError("qoName"); valid = false; }
  if (!phone)   { markError("qoPhone"); valid = false; }
  if (!address) { markError("qoAddress"); valid = false; }
  if (!pincode) { markError("qoPincode"); valid = false; }

  if (!valid) {
    showToast("Please enter all required delivery details", "error");
    return;
  }

  qoSubmitBtn.disabled = true;
  qoSubmitBtn.innerHTML = "<span>Processing Cash on Delivery Order...</span>";

  try {
    const totalAmount = Number(selectedQoProduct.price) * quickOrderQty;
    const orderPayload = {
      customerName:  name,
      phone:         phone,
      address:       address,
      pincode:       pincode,
      notes:         notes,
      paymentMethod: "Cash on Delivery (COD)",
      items: [{
        productId: selectedQoProduct.id,
        name:      selectedQoProduct.name,
        price:     Number(selectedQoProduct.price),
        quantity:  quickOrderQty,
        subtotal:  totalAmount
      }],
      totalAmount: totalAmount,
      status:      "Pending",
      createdAt:   serverTimestamp()
    };

    const docRef = await addDoc(collection(db, "orders"), orderPayload);

    closeQuickOrderModal();
    showOrderSuccess(docRef.id, totalAmount, name, address);

  } catch (err) {
    console.error("Error creating COD order:", err);
    showToast("Failed to place order. Please try again.", "error");
  } finally {
    qoSubmitBtn.disabled = false;
    qoSubmitBtn.innerHTML = "<span>Confirm Cash on Delivery Order 🚀</span>";
  }
});

// ============================================================
//  MULTI-ITEM BAG CHECKOUT MODAL
// ============================================================
function openCheckoutModal() {
  if (cart.length === 0) {
    showToast("Your bag is empty!", "error");
    return;
  }

  orderSummaryList.innerHTML = cart.map(item => `
    <li>
      <span>${item.name} × ${item.quantity}</span>
      <span>${formatINR(item.price * item.quantity)}</span>
    </li>
  `).join("");

  orderSummaryTotal.textContent = formatINR(getCartTotal());
  checkoutModal.classList.remove("hidden");
  closeCart();
  document.body.style.overflow = "hidden";
}

function closeCheckoutModal() {
  checkoutModal.classList.add("hidden");
  checkoutForm.reset();
  clearFormErrors();
  document.body.style.overflow = "";
}

cartCheckoutBtn.addEventListener("click", openCheckoutModal);
closeModalBtn.addEventListener("click", closeCheckoutModal);
checkoutModal.addEventListener("click", e => {
  if (e.target === checkoutModal) closeCheckoutModal();
});

// Multi-item Checkout Form Submission
checkoutForm.addEventListener("submit", async e => {
  e.preventDefault();
  clearFormErrors();

  const name    = document.getElementById("customerName").value.trim();
  const phone   = document.getElementById("phone").value.trim();
  const address = document.getElementById("address").value.trim();
  const pincode = document.getElementById("pincode").value.trim();
  const notes   = document.getElementById("notes").value.trim();

  let valid = true;
  if (!name)    { markError("customerName"); valid = false; }
  if (!phone)   { markError("phone"); valid = false; }
  if (!address) { markError("address"); valid = false; }
  if (!pincode) { markError("pincode"); valid = false; }

  if (!valid) {
    showToast("Please fill in all delivery details.", "error");
    return;
  }

  placeOrderBtn.disabled = true;
  placeOrderBtn.textContent = "Booking COD Order...";

  try {
    const totalAmount = getCartTotal();
    const orderPayload = {
      customerName:  name,
      phone:         phone,
      address:       address,
      pincode:       pincode,
      notes:         notes,
      paymentMethod: "Cash on Delivery (COD)",
      items: cart.map(item => ({
        productId: item.id,
        name:      item.name,
        price:     item.price,
        quantity:  item.quantity,
        subtotal:  item.price * item.quantity
      })),
      totalAmount: totalAmount,
      status:      "Pending",
      createdAt:   serverTimestamp()
    };

    const docRef = await addDoc(collection(db, "orders"), orderPayload);

    // Reset cart
    cart = [];
    saveCart();
    updateCartUI();

    closeCheckoutModal();
    showOrderSuccess(docRef.id, totalAmount, name, address);

  } catch (err) {
    console.error("Cart checkout error:", err);
    showToast("Error processing order. Please retry.", "error");
  } finally {
    placeOrderBtn.disabled = false;
    placeOrderBtn.textContent = "Place Cash on Delivery Order 📦";
  }
});

// ============================================================
//  ORDER SUCCESS MODAL
// ============================================================
function showOrderSuccess(orderId, total, name, address) {
  receiptOrderId.textContent      = `#${orderId.substring(0, 10).toUpperCase()}`;
  receiptTotalAmount.textContent   = formatINR(total);
  receiptCustomerInfo.textContent  = `${name} (${address.substring(0, 30)}...)`;

  orderSuccessModal.classList.remove("hidden");
  document.body.style.overflow = "hidden";
  showToast("Order booked successfully! ⚡", "success", 5000);
}

closeSuccessModalBtn.addEventListener("click", () => {
  orderSuccessModal.classList.add("hidden");
  document.body.style.overflow = "";
});

orderSuccessModal.addEventListener("click", e => {
  if (e.target === orderSuccessModal) {
    orderSuccessModal.classList.add("hidden");
    document.body.style.overflow = "";
  }
});

// Form error highlight helpers
function clearFormErrors() {
  document.querySelectorAll(".rinobi-form input.error, .rinobi-form textarea.error")
    .forEach(el => el.classList.remove("error"));
}

function markError(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add("error");
}

// ============================================================
//  PRODUCTS CATALOG RENDERING
// ============================================================
function renderProducts(products) {
  if (products.length === 0) {
    productsGrid.innerHTML = `
      <div class="catalog-empty">
        <div class="empty-icon">⚡</div>
        <h3>NEXT-GEN DROPS LANDING SOON</h3>
        <p>New gear and apparel will be released shortly. Check back soon or follow our Instagram for drops.</p>
        <a href="https://www.instagram.com/rinobi_store" target="_blank" rel="noopener" class="btn btn--outline btn--sm">
          Follow @rinobi_store ↗
        </a>
      </div>
    `;
    return;
  }

  productsGrid.innerHTML = products.map(product => {
    const photos = Array.isArray(product.images) && product.images.length > 0
      ? product.images
      : (product.imageUrl ? [product.imageUrl] : []);
    const mainImg = photos[0] || "";

    return `
      <article class="product-card" data-id="${product.id}">
        <div class="product-card__thumb-wrap">
          ${mainImg
            ? `<img class="product-card__img" src="${mainImg}" alt="${product.name}" loading="lazy" onerror="this.onerror=null;this.src='logo.png';" />`
            : `<div class="product-card__placeholder">
                <img src="logo.png" alt="RINOBI" class="placeholder-logo" />
                <span>RINOBI GEAR</span>
              </div>`}
          
          <div class="product-card__tag-bar">
            <span class="card-category-badge">${product.category || "EXCLUSIVE"}</span>
            <div style="display:flex; align-items:center; gap:0.4rem;">
              ${photos.length > 1 ? `<span class="photo-count-badge">📷 ${photos.length}</span>` : ""}
              <button class="card-share-btn" data-action="share" data-id="${product.id}" title="Copy Shareable Link">
                🔗 Share
              </button>
            </div>
          </div>
        </div>

        <div class="product-card__body">
          <h3 class="product-card__title">${product.name}</h3>
          
          <div class="product-card__meta">
            <div class="product-card__price">${formatINR(product.price)}</div>
            <span class="product-card__cod-badge">💵 Pay on Delivery</span>
          </div>

          <div class="product-card__actions">
            <button class="btn btn--quick-cod" data-action="quick-cod" data-id="${product.id}">
              <span>⚡ Quick Order (COD)</span>
            </button>
            <button class="btn btn--add-bag" data-action="add-bag" data-id="${product.id}" title="Add to bag">
              + Bag
            </button>
          </div>
        </div>
      </article>
    `;
  }).join("");
}

// Category and Search Filtering
function applyFilters() {
  let list = allProducts;

  if (activeCategory !== "all") {
    list = list.filter(p => p.category === activeCategory);
  }

  if (currentSearchTerm) {
    const q = currentSearchTerm.toLowerCase();
    list = list.filter(p =>
      (p.name && p.name.toLowerCase().includes(q)) ||
      (p.category && p.category.toLowerCase().includes(q))
    );
  }

  renderProducts(list);
}

function buildCategoryFilter(products) {
  const categories = [...new Set(products.map(p => p.category).filter(Boolean))].sort();

  categoryFilter.innerHTML = `
    <button class="filter-btn ${activeCategory === "all" ? "active" : ""}" data-category="all">
      All Drops
    </button>
  `;

  categories.forEach(cat => {
    const btn = document.createElement("button");
    btn.className = `filter-btn ${activeCategory === cat ? "active" : ""}`;
    btn.dataset.category = cat;
    btn.textContent = cat;
    categoryFilter.appendChild(btn);
  });
}

// Category filter click
categoryFilter.addEventListener("click", e => {
  const btn = e.target.closest(".filter-btn");
  if (!btn) return;
  document.querySelectorAll(".filter-btn").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  activeCategory = btn.dataset.category;
  applyFilters();
});

// Search input
searchInput.addEventListener("input", e => {
  currentSearchTerm = e.target.value.trim();
  applyFilters();
});

// Product Grid Event Delegation (Quick COD, Add to Bag, Share Link)
productsGrid.addEventListener("click", e => {
  const btn = e.target.closest("[data-action]");
  if (!btn) return;

  const id = btn.dataset.id;
  const product = allProducts.find(p => p.id === id);
  if (!product) return;

  const action = btn.dataset.action;
  if (action === "quick-cod") {
    openQuickOrderModal(product);
  } else if (action === "add-bag") {
    addToCart(product);
  } else if (action === "share") {
    shareProductLink(product);
  }
});

// ============================================================
//  FIRESTORE REAL-TIME PRODUCTS LISTENER
// ============================================================
(function initFirestoreListener() {
  const q = query(collection(db, "products"), orderBy("name"));

  onSnapshot(q, snapshot => {
    allProducts = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    buildCategoryFilter(allProducts);
    applyFilters();
    handleDeepLink();

  }, err => {
    console.error("Firestore products listener error:", err);
    productsGrid.innerHTML = `
      <div class="catalog-empty">
        <div class="empty-icon">⚠️</div>
        <h3>UNABLE TO CONNECT TO CLOUD</h3>
        <p>Please check your internet connection or verify Firestore rules.</p>
      </div>
    `;
  });
})();

// ============================================================
//  RETURN / EXCHANGE REQUEST SYSTEM
// ============================================================
function openReturnModal(prefillOrderId = "") {
  if (prefillOrderId) {
    const orderInput = document.getElementById("retOrderId");
    if (orderInput) orderInput.value = prefillOrderId;
  }
  returnModal.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeReturnModal() {
  returnModal.classList.add("hidden");
  returnOrderForm.reset();
  clearFormErrors();
  document.body.style.overflow = "";
}

if (openReturnNavBtn)    openReturnNavBtn.addEventListener("click", () => openReturnModal());
if (openReturnHeaderBtn) openReturnHeaderBtn.addEventListener("click", () => openReturnModal());
if (openReturnFooterBtn) openReturnFooterBtn.addEventListener("click", () => openReturnModal());
if (closeReturnModalBtn) closeReturnModalBtn.addEventListener("click", closeReturnModal);

returnModal.addEventListener("click", e => {
  if (e.target === returnModal) closeReturnModal();
});

returnOrderForm.addEventListener("submit", async e => {
  e.preventDefault();
  clearFormErrors();

  const orderId = document.getElementById("retOrderId").value.trim();
  const name    = document.getElementById("retCustomerName").value.trim();
  const phone   = document.getElementById("retPhone").value.trim();
  const reason  = document.getElementById("retReason").value;
  const notes   = document.getElementById("retNotes").value.trim();

  let valid = true;
  if (!orderId) { markError("retOrderId"); valid = false; }
  if (!name)    { markError("retCustomerName"); valid = false; }
  if (!phone)   { markError("retPhone"); valid = false; }
  if (!reason)  { markError("retReason"); valid = false; }

  if (!valid) {
    showToast("Please enter all required fields including Purchase ID", "error");
    return;
  }

  retSubmitBtn.disabled = true;
  retSubmitBtn.innerHTML = "<span>Submitting Return Request...</span>";

  try {
    const returnPayload = {
      orderId:      orderId,
      customerName: name,
      phone:        phone,
      reason:       reason,
      notes:        notes,
      status:       "Pending Pickup",
      createdAt:    serverTimestamp()
    };

    await addDoc(collection(db, "returns"), returnPayload);

    closeReturnModal();
    showToast("✓ Return request submitted! Our courier team will contact you for doorstep pickup.", "success", 7000);

  } catch (err) {
    console.error("Error submitting return:", err);
    showToast("Failed to submit return request. Please try again.", "error");
  } finally {
    retSubmitBtn.disabled = false;
    retSubmitBtn.innerHTML = "<span>Submit Return Request 🔄</span>";
  }
});

// Initialize Bag on load
updateCartUI();
