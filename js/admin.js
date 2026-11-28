// ============================================================
//  js/admin.js — Admin Dashboard Logic
//
//  Handles:
//  - Firebase Auth: login, logout, auth-guard redirect
//  - Products CRUD: add, edit, delete via Firestore
//  - Live Orders: real-time onSnapshot listener + status update
// ============================================================

import { db, auth } from "../firebase-config.js";
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// ============================================================
//  DETECT WHICH PAGE WE'RE ON
// ============================================================
const isLoginPage     = document.getElementById("loginForm")     !== null;
const isDashboardPage = document.getElementById("tab-products")  !== null;

// ---- Toast helper (available on both pages) ----
const toastEl = document.getElementById("toast");
function showToast(message, type = "", duration = 3000) {
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.className   = `toast show ${type}`;
  setTimeout(() => { toastEl.className = "toast"; }, duration);
}

// ============================================================
//  AUTH GUARD — runs on every page load
//  Redirect unauthenticated → login.html
//  Redirect authenticated login page → dashboard.html
// ============================================================
let dashboardInitialized = false;

onAuthStateChanged(auth, user => {
  if (isDashboardPage) {
    if (!user) {
      // Not logged in → send to login
      window.location.replace("login.html");
    } else {
      // Show email in navbar
      const emailEl = document.getElementById("adminEmail");
      if (emailEl) emailEl.textContent = user.email;
      // Boot dashboard features once
      if (!dashboardInitialized) {
        dashboardInitialized = true;
        initDashboard();
      }
    }
  }

  if (isLoginPage) {
    if (user) {
      // Already logged in → go to dashboard
      window.location.replace("dashboard.html");
    }
  }
});

// ============================================================
//  LOGIN PAGE
// ============================================================
if (isLoginPage) {
  const loginForm  = document.getElementById("loginForm");
  const loginBtn   = document.getElementById("loginBtn");
  const loginError = document.getElementById("loginError");
  const togglePwd  = document.getElementById("togglePwd");
  const pwdInput   = document.getElementById("password");

  // Show/hide password
  togglePwd.addEventListener("click", () => {
    const show = pwdInput.type === "password";
    pwdInput.type   = show ? "text" : "password";
    togglePwd.textContent = show ? "🙈" : "👁️";
  });

  loginForm.addEventListener("submit", async e => {
    e.preventDefault();
    loginError.classList.add("hidden");

    const email    = document.getElementById("email").value.trim();
    const password = pwdInput.value;

    if (!email || !password) {
      loginError.textContent = "Please enter both email and password.";
      loginError.classList.remove("hidden");
      loginError.className = "alert alert--error";
      return;
    }

    loginBtn.disabled    = true;
    loginBtn.textContent = "Signing in…";

    try {
      await signInWithEmailAndPassword(auth, email, password);
      // onAuthStateChanged will redirect to dashboard
    } catch (err) {
      console.error("Login error:", err);
      loginError.textContent = friendlyAuthError(err.code);
      loginError.className   = "alert alert--error";
      loginError.classList.remove("hidden");
    } finally {
      loginBtn.disabled    = false;
      loginBtn.textContent = "Sign In";
    }
  });

  /**
   * Converts Firebase auth error codes into human-friendly messages.
   * @param {string} code - Firebase error code.
   * @returns {string}
   */
  function friendlyAuthError(code) {
    const map = {
      "auth/invalid-email":         "Invalid email address.",
      "auth/user-not-found":        "No account found with this email.",
      "auth/wrong-password":        "Incorrect password. Please try again.",
      "auth/invalid-credential":    "Incorrect email or password.",
      "auth/too-many-requests":     "Too many failed attempts. Try again later.",
      "auth/network-request-failed":"Network error. Check your connection."
    };
    return map[code] || "Login failed. Please check your credentials.";
  }
}

// ============================================================
//  DASHBOARD — Initialise after auth check
// ============================================================
function initDashboard() {

  // ---- Logout ----
  document.getElementById("logoutBtn").addEventListener("click", async () => {
    try {
      await signOut(auth);
      window.location.replace("login.html");
    } catch (err) {
      console.error("Logout error:", err);
      showToast("Logout failed. Please try again.", "error");
    }
  });

  // ---- Tab switching ----
  const tabBtns   = document.querySelectorAll(".tab-btn");
  const tabPanels = document.querySelectorAll(".tab-panel");
  tabBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      tabBtns.forEach(b => b.classList.remove("active"));
      tabPanels.forEach(p => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
    });
  });

  // ---- Init all sections ----
  initProducts();
  initOrders();
  initReturns();
}

// ============================================================
//  PRODUCTS SECTION
// ============================================================
function initProducts() {

  // DOM refs
  const productForm       = document.getElementById("productForm");
  const productFormTitle  = document.getElementById("productFormTitle");
  const productSubmitBtn  = document.getElementById("productSubmitBtn");
  const cancelEditBtn     = document.getElementById("cancelEditBtn");
  const editProductIdEl   = document.getElementById("editProductId");
  const formAlert         = document.getElementById("formAlert");
  const productsList      = document.getElementById("productsList");
  const productCount      = document.getElementById("productCount");
  const productSearch     = document.getElementById("productSearch");
  const productFileInput  = document.getElementById("productFileInput");
  const imagePreviewGrid  = document.getElementById("imagePreviewGrid");
  const productImageUrls  = document.getElementById("productImageUrls");

  let allProducts    = [];   // Cached for search
  let isEditMode     = false;
  let currentPhotos  = [];   // Holds Base64 / URL strings for the product

  // Client-side lightweight image compressor (resizes to max 600px width, 65% quality JPEG to stay well below Firestore 1MB limit)
  function compressImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const MAX_WIDTH = 600;
          const scale = Math.min(1, MAX_WIDTH / img.width);
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.65));
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // Render photo preview thumbnails
  function renderPhotoPreviews() {
    if (!imagePreviewGrid) return;
    if (currentPhotos.length === 0) {
      imagePreviewGrid.innerHTML = "";
      return;
    }

    imagePreviewGrid.innerHTML = currentPhotos.map((src, idx) => `
      <div class="preview-item">
        <img src="${src}" alt="Preview ${idx + 1}" />
        <button type="button" class="preview-remove-btn" data-index="${idx}" title="Remove photo">✕</button>
      </div>
    `).join("");
  }

  // Remove photo from preview
  if (imagePreviewGrid) {
    imagePreviewGrid.addEventListener("click", e => {
      const btn = e.target.closest(".preview-remove-btn");
      if (!btn) return;
      const idx = parseInt(btn.dataset.index, 10);
      currentPhotos.splice(idx, 1);
      renderPhotoPreviews();
    });
  }

  // Handle direct file picker (multiple photos from phone or computer)
  if (productFileInput) {
    productFileInput.addEventListener("change", async e => {
      const files = Array.from(e.target.files);
      if (files.length === 0) return;

      productSubmitBtn.disabled = true;
      productSubmitBtn.textContent = "Processing photos...";

      try {
        for (const file of files) {
          if (!file.type.startsWith("image/")) continue;
          const compressed = await compressImageFile(file);
          currentPhotos.push(compressed);
        }
        renderPhotoPreviews();
      } catch (err) {
        console.error("Image compression error:", err);
        setFormAlert("Could not process one of the images.");
      } finally {
        productFileInput.value = "";
        productSubmitBtn.disabled = false;
        productSubmitBtn.textContent = isEditMode ? "Save Changes" : "Deploy to RINOBI Store";
      }
    });
  }

  // Handle optional web URLs textarea
  if (productImageUrls) {
    productImageUrls.addEventListener("input", () => {
      const urls = productImageUrls.value.split("\n").map(u => u.trim()).filter(Boolean);
      urls.forEach(url => {
        if (!currentPhotos.includes(url)) currentPhotos.push(url);
      });
      renderPhotoPreviews();
    });
  }

  // Show form alert
  function setFormAlert(message, type = "error") {
    formAlert.innerHTML   = message;
    formAlert.className   = `alert alert--${type}`;
    formAlert.classList.remove("hidden");
    formAlert.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => formAlert.classList.add("hidden"), 12000);
  }

  // Reset form
  function resetForm() {
    productForm.reset();
    editProductIdEl.value = "";
    isEditMode            = false;
    currentPhotos         = [];
    renderPhotoPreviews();
    productFormTitle.textContent  = "Deploy New Drop / Product";
    productSubmitBtn.textContent  = "Deploy to RINOBI Store";
    cancelEditBtn.classList.add("hidden");
    formAlert.classList.add("hidden");
  }

  // Fill sample dummy product
  const fillSampleBtn = document.getElementById("fillSampleBtn");
  if (fillSampleBtn) {
    fillSampleBtn.addEventListener("click", () => {
      document.getElementById("productName").value = "RINOBI Stealth Cyber Hoodie (Sample)";
      document.getElementById("productPrice").value = "1999";
      document.getElementById("productStock").value = "25";
      document.getElementById("productCategory").value = "Apparel";
      currentPhotos = ["../logo.png"];
      renderPhotoPreviews();
      showToast("Sample data filled! Click 'Deploy to RINOBI Store' to test adding it.", "success", 4000);
    });
  }

  cancelEditBtn.addEventListener("click", resetForm);

  // Validate form
  function validateProductForm(data) {
    if (!data.name) { setFormAlert("Product name is required."); return false; }
    if (!data.price || isNaN(data.price) || data.price < 0) {
      setFormAlert("Please enter a valid price in INR."); return false;
    }
    return true;
  }

  // Submit: Add or Update Product
  productForm.addEventListener("submit", async e => {
    e.preventDefault();
    formAlert.classList.add("hidden");

    // Gather any additional URLs from textarea
    if (productImageUrls && productImageUrls.value.trim()) {
      const urls = productImageUrls.value.split("\n").map(u => u.trim()).filter(Boolean);
      urls.forEach(url => {
        if (!currentPhotos.includes(url)) currentPhotos.push(url);
      });
    }

    const data = {
      name:     document.getElementById("productName").value.trim(),
      price:    parseFloat(document.getElementById("productPrice").value),
      stock:    parseInt(document.getElementById("productStock").value) || 0,
      category: document.getElementById("productCategory").value.trim(),
      images:   currentPhotos,
      imageUrl: currentPhotos[0] || ""
    };

    if (!validateProductForm(data)) return;

    productSubmitBtn.disabled    = true;
    productSubmitBtn.textContent = isEditMode ? "Saving…" : "Deploying…";

    try {
      if (isEditMode) {
        const id = editProductIdEl.value;
        await updateDoc(doc(db, "products", id), data);
        showToast("Product updated with photos!", "success");
      } else {
        data.createdAt = serverTimestamp();
        await addDoc(collection(db, "products"), data);
        showToast("Product deployed with multiple photos!", "success");
      }
      resetForm();
    } catch (err) {
      console.error("Error saving product:", err);
      let msg = "Failed to save product: " + (err.message || err.code || err);
      if (err.code === "permission-denied" || (err.message && err.message.toLowerCase().includes("permission"))) {
        msg = `⚠️ <strong>Permission Denied:</strong> Firebase Console-ൽ Firestore Rules പബ്ലിഷ് ചെയ്തിട്ടില്ല. ദയവായി Firebase Console -> Firestore Database -> Rules ടാബിൽ ചെന്ന് <code>firestore-rules.txt</code>-ലെ റൂളുകൾ പേസ്റ്റ് ചെയ്ത് <strong>Publish</strong> ക്ലിക്ക് ചെയ്യുക.`;
      } else if (err.message && (err.message.includes("larger than") || err.message.includes("maximum size"))) {
        msg = `⚠️ ഫോട്ടോകളുടെ വലിപ്പം കൂടുതലാണ്. ദയവായി 1-2 ഫോട്ടോകൾ മാത്രം നൽകി വീണ്ടും ശ്രമിക്കുക.`;
      }
      setFormAlert(msg);
    } finally {
      productSubmitBtn.disabled    = false;
      productSubmitBtn.textContent = isEditMode ? "Save Changes" : "Deploy to RINOBI Store";
    }
  });

  // Edit action
  function startEdit(product) {
    isEditMode                           = true;
    editProductIdEl.value                = product.id;
    document.getElementById("productName").value     = product.name     || "";
    document.getElementById("productPrice").value    = product.price    || "";
    document.getElementById("productStock").value    = product.stock    ?? "";
    document.getElementById("productCategory").value = product.category || "";

    currentPhotos = Array.isArray(product.images) && product.images.length > 0
      ? [...product.images]
      : (product.imageUrl ? [product.imageUrl] : []);

    renderPhotoPreviews();

    productFormTitle.textContent  = "Edit Product";
    productSubmitBtn.textContent  = "Save Changes";
    cancelEditBtn.classList.remove("hidden");

    productForm.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Delete action
  async function deleteProduct(id, name) {
    if (!confirm(`Are you sure you want to delete "${name}"? This cannot be undone.`)) return;
    try {
      await deleteDoc(doc(db, "products", id));
      showToast("Product deleted.", "success");
    } catch (err) {
      console.error("Delete error:", err);
      showToast("Failed to delete product.", "error");
    }
  }

  // Render product list with photo count
  function renderProductList(products) {
    productCount.textContent = products.length;
    if (products.length === 0) {
      productsList.innerHTML = `<p class="empty-state">📦 No products yet. Add one using the form!</p>`;
      return;
    }
    productsList.innerHTML = products.map(p => {
      const photos = Array.isArray(p.images) && p.images.length > 0 ? p.images : (p.imageUrl ? [p.imageUrl] : []);
      const mainThumb = photos[0] || "";

      return `
        <div class="product-row" data-id="${p.id}">
          ${mainThumb
            ? `<img class="product-row__thumb" src="${mainThumb}" alt="${p.name}" loading="lazy" onerror="this.src='../logo.png'" />`
            : `<div class="product-row__thumb-placeholder">🛍️</div>`}
          <div class="product-row__info">
            <div class="product-row__name">${p.name}</div>
            <div class="product-row__meta">
              ₹${Number(p.price).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              ${p.category ? ` · ${p.category}` : ""}
              ${photos.length > 1 ? ` · <strong style="color:var(--clr-primary);">📷 ${photos.length} photos</strong>` : ""}
            </div>
          </div>
          <div class="product-row__actions">
            <button class="btn btn--outline btn--xs" data-action="edit" data-id="${p.id}" aria-label="Edit ${p.name}">✏️ Edit</button>
            <button class="btn btn--danger btn--xs"  data-action="delete" data-id="${p.id}" aria-label="Delete ${p.name}">🗑️ Delete</button>
          </div>
        </div>
      `;
    }).join("");
  }

  // Event delegation for edit/delete
  productsList.addEventListener("click", e => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const id      = btn.dataset.id;
    const action  = btn.dataset.action;
    const product = allProducts.find(p => p.id === id);
    if (!product) return;
    if (action === "edit")   startEdit(product);
    if (action === "delete") deleteProduct(id, product.name);
  });

  // Search filter
  productSearch.addEventListener("input", () => {
    const q = productSearch.value.toLowerCase();
    renderProductList(
      allProducts.filter(p =>
        p.name.toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q)
      )
    );
  });

  // ---- Real-time listener (fetch all and sort in JS so no doc is ever hidden) ----
  const q = query(collection(db, "products"));
  onSnapshot(q, snapshot => {
    allProducts = snapshot.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    // Re-apply any active search query
    const searchQ = productSearch.value.toLowerCase();
    renderProductList(searchQ
      ? allProducts.filter(p =>
          (p.name || "").toLowerCase().includes(searchQ) ||
          (p.category || "").toLowerCase().includes(searchQ))
      : allProducts
    );
  }, err => {
    console.error("Products listener error:", err);
    productsList.innerHTML = `<p class="empty-state" style="color:var(--clr-danger)">⚠️ Failed to load products: ${err.message}</p>`;
  });
}

// ============================================================
//  ORDERS SECTION
// ============================================================
function initOrders() {

  const ordersList  = document.getElementById("ordersList");
  const orderCount  = document.getElementById("orderCount");
  const filterChips = document.querySelectorAll(".filter-chip");

  let allOrders      = [];
  let activeFilter   = "all";

  // Status filter chips
  filterChips.forEach(chip => {
    chip.addEventListener("click", () => {
      filterChips.forEach(c => c.classList.remove("active"));
      chip.classList.add("active");
      activeFilter = chip.dataset.status;
      renderOrders();
    });
  });

  /** Formats a Firestore timestamp into a readable string. */
  function formatDate(ts) {
    if (!ts) return "—";
    try {
      return ts.toDate().toLocaleString("en-IN", {
        day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit"
      });
    } catch {
      return "—";
    }
  }

  /** Renders orders based on the active filter. */
  function renderOrders() {
    const filtered = activeFilter === "all"
      ? allOrders
      : allOrders.filter(o => o.status === activeFilter);

    orderCount.textContent = filtered.length;

    if (filtered.length === 0) {
      ordersList.innerHTML = `<p class="empty-state">📭 No orders found for this filter.</p>`;
      return;
    }

    ordersList.innerHTML = filtered.map(order => `
      <div class="order-card" data-order-id="${order.id}">

        <!-- Header -->
        <div class="order-card__header">
          <div>
            <div class="order-card__id">Order #${order.id}</div>
            <div class="order-card__time">🕐 ${formatDate(order.createdAt)}</div>
          </div>
          <div style="display:flex; align-items:center; gap:0.5rem;">
            <span class="badge" style="background:rgba(0,229,255,0.15); color:#00e5ff; font-size:0.7rem; padding:0.2rem 0.5rem;">💵 COD</span>
            <span class="status-badge ${order.status || "Pending"}">${order.status || "Pending"}</span>
          </div>
          <div class="order-card__total">₹${Number(order.totalAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</div>
        </div>

        <!-- Body -->
        <div class="order-card__body">

          <!-- Customer Info + Items -->
          <div>
            <div class="order-customer">
              <h4>👤 ${order.customerName || "N/A"}</h4>
              <p>📞 <a href="tel:${order.phone}" style="color:var(--clr-primary); font-weight:700;">${order.phone || "—"}</a></p>
              <p>📍 ${order.address || "—"}${order.pincode ? ` — PIN: <strong>${order.pincode}</strong>` : ""}</p>
              ${order.notes ? `<p class="notes">📝 Notes: ${order.notes}</p>` : ""}
            </div>

            <div class="order-items">
              <h5>Items Ordered</h5>
              <ul>
                ${(order.items || []).map(item => `
                  <li>
                    <span>${item.name} × ${item.quantity}</span>
                    <span>₹${Number(item.subtotal || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                  </li>
                `).join("")}
              </ul>
            </div>
          </div>

          <!-- Status Selector -->
          <div class="status-select-wrap">
            <label for="status-${order.id}">Update Status</label>
            <select
              class="status-select"
              id="status-${order.id}"
              data-order-id="${order.id}"
              aria-label="Update order status">
              <option value="Pending"   ${order.status === "Pending"   ? "selected" : ""}>⏳ Pending</option>
              <option value="Confirmed" ${order.status === "Confirmed" ? "selected" : ""}>✅ Confirmed</option>
              <option value="Shipped"   ${order.status === "Shipped"   ? "selected" : ""}>🚚 Shipped</option>
              <option value="Delivered" ${order.status === "Delivered" ? "selected" : ""}>📦 Delivered</option>
            </select>
          </div>

        </div>
      </div>
    `).join("");

    // Attach change listeners to all status dropdowns
    ordersList.querySelectorAll(".status-select").forEach(select => {
      select.addEventListener("change", handleStatusChange);
    });
  }

  /** Handles status dropdown change → updates Firestore. */
  async function handleStatusChange(e) {
    const select    = e.target;
    const orderId   = select.dataset.orderId;
    const newStatus = select.value;

    select.classList.add("saving");
    select.disabled = true;

    try {
      await updateDoc(doc(db, "orders", orderId), { status: newStatus });
      showToast(`Order status updated to "${newStatus}".`, "success");
    } catch (err) {
      console.error("Status update error:", err);
      showToast("Failed to update status. Please try again.", "error");
      // Revert select to previous value
      const order = allOrders.find(o => o.id === orderId);
      if (order) select.value = order.status;
    } finally {
      select.classList.remove("saving");
      select.disabled = false;
    }
  }

  // ---- Real-time orders listener (newest first) ----
  const q = query(collection(db, "orders"), orderBy("createdAt", "desc"));
  onSnapshot(q, snapshot => {
    allOrders = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    renderOrders();
  }, err => {
    console.error("Orders listener error:", err);
    ordersList.innerHTML = `<p class="empty-state" style="color:var(--clr-danger)">⚠️ Failed to load orders. Check Firestore rules.</p>`;
  });
}

// ============================================================
//  RETURNED PRODUCTS SECTION
// ============================================================
function initReturns() {
  const returnsList      = document.getElementById("returnsList");
  const returnCount      = document.getElementById("returnCount");
  const returnPanelCount = document.getElementById("returnPanelCount");
  const filterChips      = document.querySelectorAll("#returnFilters .filter-chip");

  let allReturns    = [];
  let activeFilter  = "all";

  // Filter chips
  filterChips.forEach(chip => {
    chip.addEventListener("click", () => {
      filterChips.forEach(c => c.classList.remove("active"));
      chip.classList.add("active");
      activeFilter = chip.dataset.returnStatus;
      renderReturns();
    });
  });

  function formatDate(ts) {
    if (!ts) return "—";
    try {
      return ts.toDate().toLocaleString("en-IN", {
        day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit"
      });
    } catch {
      return "—";
    }
  }

  function renderReturns() {
    const filtered = activeFilter === "all"
      ? allReturns
      : allReturns.filter(r => r.status === activeFilter);

    if (returnPanelCount) returnPanelCount.textContent = filtered.length;

    if (filtered.length === 0) {
      returnsList.innerHTML = `<p class="empty-state">🔄 No returned product requests found for this filter.</p>`;
      return;
    }

    returnsList.innerHTML = filtered.map(ret => {
      const statusClass = ret.status === "Approved & Refunded" ? "Delivered" :
                          ret.status === "Rejected" ? "none" : "Pending";

      return `
        <div class="order-card" data-return-id="${ret.id}">
          <div class="order-card__header">
            <div>
              <div class="order-card__id">Purchase / Order ID: <strong style="color:var(--clr-primary); font-size:0.95rem;">${ret.orderId || "—"}</strong></div>
              <div class="order-card__time">🕐 Requested on: ${formatDate(ret.createdAt)}</div>
            </div>
            <span class="status-badge ${statusClass}">${ret.status || "Pending Pickup"}</span>
          </div>

          <div class="order-card__body">
            <div class="order-customer">
              <h4>👤 ${ret.customerName || "Customer"}</h4>
              <p>📞 Phone: <a href="tel:${ret.phone}" style="color:var(--clr-primary); font-weight:700;">${ret.phone || "—"}</a></p>
              <p><strong>Reason for Return:</strong> <span style="color:#d97706; font-weight:700;">${ret.reason || "Not specified"}</span></p>
              ${ret.notes ? `<p class="notes" style="margin-top:0.4rem;">📝 Customer Notes: "${ret.notes}"</p>` : ""}
            </div>

            <div class="status-select-wrap">
              <label for="ret-status-${ret.id}">Return Action / Status</label>
              <select
                class="status-select return-status-select"
                id="ret-status-${ret.id}"
                data-return-id="${ret.id}"
                aria-label="Update return status">
                <option value="Pending Pickup"       ${ret.status === "Pending Pickup"       ? "selected" : ""}>⏳ Pending Pickup</option>
                <option value="Approved & Refunded" ${ret.status === "Approved & Refunded" ? "selected" : ""}>✅ Approved & Refunded</option>
                <option value="Rejected"            ${ret.status === "Rejected"            ? "selected" : ""}>❌ Rejected</option>
              </select>
            </div>
          </div>
        </div>
      `;
    }).join("");

    // Attach listeners
    returnsList.querySelectorAll(".return-status-select").forEach(select => {
      select.addEventListener("change", handleReturnStatusChange);
    });
  }

  async function handleReturnStatusChange(e) {
    const select    = e.target;
    const returnId  = select.dataset.returnId;
    const newStatus = select.value;

    select.classList.add("saving");
    select.disabled = true;

    try {
      await updateDoc(doc(db, "returns", returnId), { status: newStatus });
      showToast(`Return status updated to "${newStatus}".`, "success");
    } catch (err) {
      console.error("Return update error:", err);
      showToast("Failed to update return status.", "error");
      const r = allReturns.find(item => item.id === returnId);
      if (r) select.value = r.status;
    } finally {
      select.classList.remove("saving");
      select.disabled = false;
    }
  }

  // Real-time listener for returns collection
  const qReturns = query(collection(db, "returns"), orderBy("createdAt", "desc"));
  onSnapshot(qReturns, snapshot => {
    allReturns = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    if (returnCount) returnCount.textContent = allReturns.length;
    renderReturns();
  }, err => {
    console.error("Returns listener error:", err);
    returnsList.innerHTML = `<p class="empty-state" style="color:var(--clr-danger)">⚠️ Failed to load returns. Check Firestore rules.</p>`;
  });
}
