(function () {
  "use strict";
  var CFG = window.SITE_CONFIG || {};
  var BASE = (CFG.API_BASE || "").replace(/\/?$/, "/");
  var $ = function (id) { return document.getElementById(id); };

  var state = { cols: 2, settings: {}, categories: [], products: [], loaded: false, cat: 0, q: "", cart: [], cur: null, qty: 1 };

  // ---------- أدوات ----------
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function money(n) {
    n = Number(n) || 0;
    return n.toLocaleString("en-US", { maximumFractionDigits: 2 }) + " " + (state.settings.currency || "د.ع");
  }
  function moneyHtml(n) {
    n = Number(n) || 0;
    return n.toLocaleString("en-US", { maximumFractionDigits: 2 }) + ' <small class="cur">' + esc(state.settings.currency || "د.ع") + "</small>";
  }
  function img(path) {
    path = String(path || "").trim();
    if (!path) return "logo.jpg";
    if (/^https?:\/\//i.test(path)) return path.replace(/^http:\/\//i, "https://");
    return BASE + path.replace(/^\/+/, "") + "?i=1";
  }
  var toastT;
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("show"); }, 2200);
  }
  function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function load(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }

  // ---------- الاتصال بالـ API (نفس واجهة التطبيق) ----------
  function api(action, body) {
    var url = BASE + "api.php?action=" + encodeURIComponent(action) + "&i=1&t=" + Date.now();
    var opt = {};
    if (body) {
      opt.method = "POST"; // طلب بسيط بدون preflight
      opt.body = new URLSearchParams(body);
    }
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 20000) : null;
    if (ctl) opt.signal = ctl.signal;
    return fetch(url, opt).then(function (r) { return r.text(); }).then(function (txt) {
      var j;
      try { j = JSON.parse(txt); } catch (e) { throw new Error("تعذر الاتصال بالمتجر حالياً، حاول مرة أخرى"); }
      return j;
    }).then(function (j) { clearTimeout(timer); return j; }, function (e) { clearTimeout(timer); throw e; });
  }

  // ---------- تحميل البيانات ----------
  function applyBootstrap(d) {
    state.settings = d.settings || {};
    state.categories = d.categories || [];
    state.products = d.products || [];
    state.loaded = true;
    syncCartPrices();
    renderStatic(); renderCats(); renderGrid(); renderCart();
    hideSplash();
  }
  function hideSplash() {
    var s = $("splash"); if (!s || s.classList.contains("out")) return;
    s.classList.add("out"); setTimeout(function () { s.hidden = true; }, 450);
  }
  var retryT;
  function refresh(silent) {
    return api("bootstrap").then(function (j) {
      if (!j.ok) throw new Error(j.message || "خطأ");
      store("bootstrap", j.data);
      applyBootstrap(j.data);
    }).catch(function () {
      // قبل أول تحميل ناجح: تبقى شاشة "جاري التحميل" وتُعاد المحاولة تلقائياً بصمت
      if (!state.loaded) { clearTimeout(retryT); retryT = setTimeout(function () { refresh(true); }, 3000); }
      else if (!silent) toast("تعذر التحديث، يتم عرض آخر بيانات محفوظة");
    });
  }

  // ---------- الواجهة ----------
  function renderStatic() {
    var s = state.settings;
    if (s.store_name) { $("storeName").textContent = String(s.store_name).replace(/^\s*بقالة\s+/, ""); $("footName").textContent = s.store_name; document.title = s.store_name + " | " + (s.store_subtitle || ""); }
    if (s.store_subtitle) $("storeSub").textContent = s.store_subtitle;
    if (s.store_address) $("storeAddr").textContent = s.store_address;
    if (s.store_phone) {
      $("storePhone").textContent = s.store_phone;
      $("callBtn").href = "tel:" + String(s.store_phone).replace(/\s+/g, "");
    }
    var wa = String(s.store_whatsapp || "").replace(/\D+/g, "");
    $("waBtn").hidden = !wa; if (wa) $("waBtn").href = "https://wa.me/" + wa;
    $("callBtn").hidden = !s.store_phone;
    var an = $("announce"); an.hidden = !s.announcement; an.textContent = s.announcement || "";
    $("closedNote").hidden = !(s.is_open === false || s.is_open === "0" || s.is_open === 0);
  }
  function renderCats() {
    var h = '<button class="cat' + (state.cat === 0 ? " on" : "") + '" data-c="0">الكل</button>';
    state.categories.forEach(function (c) {
      h += '<button class="cat' + (state.cat === c.id ? " on" : "") + '" data-c="' + Number(c.id) + '">' + esc(c.name) + "</button>";
    });
    $("cats").innerHTML = h;
  }
  function filtered() {
    var q = state.q.trim().toLowerCase();
    return state.products.filter(function (p) {
      if (state.cat && p.category_id !== state.cat) return false;
      if (q && (p.name + " " + (p.description || "")).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
  }
  function defaultCols() { return 2; }
  function applyCols(n, save) {
    n = Math.min(5, Math.max(2, Number(n) || 2)); state.cols = n;
    var g = $("grid"); g.style.setProperty("--cols", n); g.className = "grid c" + n;
    Array.prototype.forEach.call($("cols").children, function (b) { b.classList.toggle("on", Number(b.getAttribute("data-n")) === n); });
    var cn = $("colsNum"); if (cn) cn.textContent = n;
    if (save) { try { localStorage.setItem("cols", String(n)); } catch (e) {} }
  }
  function renderGrid() {
    var list = filtered(), st = $("state");
    if (!list.length) {
      st.hidden = false;
      st.textContent = state.products.length ? "لا توجد منتجات مطابقة" : "لا توجد منتجات حالياً";
      $("grid").innerHTML = ""; return;
    }
    st.hidden = true;
    $("grid").innerHTML = list.map(function (p) {
      var off = p.old_price > p.price ? '<span class="tag">خصم</span>' : "";
      var na = !p.available;
      return '<article class="card" data-id="' + p.id + '">' + (na ? '<span class="tag off">غير متوفر</span>' : off) +
        '<button class="im" data-open="' + p.id + '" aria-label="' + esc(p.name) + '"><img loading="lazy" referrerpolicy="no-referrer" src="' + esc(img(p.main_image)) + '" alt="' + esc(p.name) + '" onerror="this.onerror=null;this.src=\'logo.jpg\'"></button>' +
        '<div class="info"><h3 data-open="' + p.id + '">' + esc(p.name) + '</h3>' +
        '<div class="price-row"><span class="price">' + moneyHtml(p.price) + '</span>' + (p.old_price > p.price ? "<del>" + moneyHtml(p.old_price) + "</del>" : "") + "</div>" +
        '<span class="meta">' + esc(p.unit || "") + "</span>" +
        '<button class="add" data-add="' + p.id + '"' + (na ? " disabled" : "") + ">" + (na ? "غير متوفر" : '<span class="long">إضافة للسلة</span><span class="short">+ أضف</span>') + "</button></div></article>";
    }).join("");
  }

  // ---------- نافذة المنتج ----------
  function byId(id) { id = Number(id); return state.products.filter(function (p) { return p.id === id; })[0]; }
  function openProduct(id) {
    var p = byId(id); if (!p) return;
    state.cur = p; state.qty = 1;
    var imgs = [];
    if (p.main_image) imgs.push(p.main_image);
    (p.gallery_images || []).forEach(function (g) { if (g && imgs.indexOf(g) === -1) imgs.push(g); });
    if (!imgs.length) imgs.push("");
    $("pName").textContent = p.name;
    $("pPrice").textContent = money(p.price);
    $("pOld").textContent = p.old_price > p.price ? money(p.old_price) : "";
    $("pUnit").textContent = p.unit ? "/ " + p.unit : "";
    $("pDesc").textContent = p.description || ""; $("pDesc").hidden = !p.description;
    $("pQty").textContent = 1;
    $("pAdd").disabled = !p.available; $("pAdd").textContent = p.available ? "إضافة للسلة" : "غير متوفر";
    function show(i) {
      $("pImg").src = img(imgs[i]); $("pImg").alt = p.name;
      Array.prototype.forEach.call($("pThumbs").children, function (t, k) { t.classList.toggle("on", k === i); });
    }
    $("pThumbs").innerHTML = imgs.length > 1 ? imgs.map(function (g, i) {
      return '<img referrerpolicy="no-referrer" src="' + esc(img(g)) + '" data-t="' + i + '" alt="">';
    }).join("") : "";
    $("pThumbs").onclick = function (e) { var t = e.target.getAttribute && e.target.getAttribute("data-t"); if (t !== null && t !== undefined) show(Number(t)); };
    $("pImg").onerror = function () { this.onerror = null; this.src = "logo.jpg"; };
    show(0); openOv("prodOv");
  }

  // ---------- السلة ----------
  function saveCart() { store("cart", state.cart); }
  function cartCount() { return state.cart.reduce(function (a, i) { return a + i.qty; }, 0); }
  function syncCartPrices() {
    state.cart = state.cart.filter(function (i) { var p = byId(i.id); if (p) { i.price = p.price; i.name = p.name; i.image = p.main_image || ""; i.unit = p.unit; } return !p || p.available; });
    saveCart();
  }
  function addToCart(id, qty) {
    var p = byId(id); if (!p || !p.available) return;
    var it = state.cart.filter(function (i) { return i.id === p.id; })[0];
    if (it) it.qty += qty; else state.cart.push({ id: p.id, name: p.name, price: p.price, unit: p.unit, image: p.main_image || "", qty: qty });
    saveCart(); renderCart(); toast("تمت إضافة «" + p.name + "» للسلة");
  }
  function totals() {
    var sub = state.cart.reduce(function (a, i) { return a + i.price * i.qty; }, 0);
    var fee = Number(state.settings.delivery_fee) || 0;
    return { sub: sub, fee: fee, tot: sub + fee };
  }
  function renderCart() {
    var n = cartCount(), b = $("cartBadge");
    b.hidden = n === 0; b.textContent = n;
    var empty = state.cart.length === 0;
    $("cartEmpty").hidden = !empty; $("orderForm").hidden = empty;
    $("cartList").innerHTML = state.cart.map(function (i, k) {
      return '<div class="line"><img referrerpolicy="no-referrer" src="' + esc(img(i.image)) + '" alt="" onerror="this.onerror=null;this.src=\'logo.jpg\'">' +
        '<div class="li"><b>' + esc(i.name) + "</b><small>" + money(i.price) + (i.unit ? " / " + esc(i.unit) : "") + "</small>" +
        '<div class="lr"><div class="qty"><button type="button" data-dec="' + k + '" aria-label="أنقص">−</button><span>' + i.qty + '</span><button type="button" data-inc="' + k + '" aria-label="زِد">+</button></div>' +
        '<span class="lt">' + money(i.price * i.qty) + "</span></div></div>" +
        '<button type="button" class="rm" data-rm="' + k + '" aria-label="حذف"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4h6v3"/></svg></button></div>';
    }).join("");
    var t = totals();
    $("sSub").textContent = money(t.sub);
    $("sFee").textContent = t.fee > 0 ? money(t.fee) : "مجاني";
    $("sTot").textContent = money(t.tot);
  }

  // ---------- إرسال الطلب ----------
  function submitOrder(e) {
    e.preventDefault();
    var f = e.target, err = $("formErr"); err.hidden = true;
    var phone = f.phone.value.trim(), address = f.address.value.trim();
    if (phone.replace(/\D/g, "").length < 6) return showErr("يرجى إدخال رقم هاتف صحيح");
    if (address.length < 3) return showErr("يرجى إدخال عنوان التوصيل");
    if (!state.cart.length) return showErr("سلة المشتريات فارغة");
    function showErr(m) { err.textContent = m; err.hidden = false; }
    var btn = $("sendBtn"); btn.disabled = true; btn.textContent = "جاري الإرسال...";
    var items = state.cart.map(function (i) { return { product_id: i.id, name: i.name, price: i.price, quantity: i.qty, image: i.image }; });
    api("create_order", {
      phone: phone, address: address, customer_name: f.customer_name.value.trim(),
      notes: f.notes.value.trim(), items: JSON.stringify(items)
    }).then(function (j) {
      if (!j.ok) throw new Error(j.message || "تعذر إرسال الطلب");
      store("contact", { phone: phone, address: address, name: f.customer_name.value.trim() });
      state.cart = []; saveCart(); renderCart(); f.notes.value = "";
      closeOv("cartOv");
      $("okMsg").textContent = j.message || "تم إرسال طلبك بنجاح";
      openOv("okOv");
    }).catch(function (x) { showErr(x.message || "تعذر إرسال الطلب، حاول مرة أخرى"); })
      .then(function () { btn.disabled = false; btn.textContent = "تأكيد وإرسال الطلب"; });
  }

  // ---------- النوافذ ----------
  function openOv(id) { $(id).hidden = false; document.body.style.overflow = "hidden"; }
  function closeOv(id) {
    $(id).hidden = true;
    if (["prodOv", "cartOv", "okOv"].every(function (x) { return $(x).hidden; })) document.body.style.overflow = "";
  }

  // ---------- الأحداث ----------
  document.addEventListener("click", function (e) {
    var t = e.target, el;
    if ((el = t.closest("[data-c]"))) { state.cat = Number(el.getAttribute("data-c")); renderCats(); renderGrid(); return; }
    if ((el = t.closest("[data-add]"))) { addToCart(el.getAttribute("data-add"), 1); return; }
    if ((el = t.closest("[data-open]"))) { openProduct(el.getAttribute("data-open")); return; }
    if ((el = t.closest("[data-inc]"))) { state.cart[el.getAttribute("data-inc")].qty++; saveCart(); renderCart(); return; }
    if ((el = t.closest("[data-dec]"))) { var i = state.cart[el.getAttribute("data-dec")]; if (i.qty > 1) i.qty--; saveCart(); renderCart(); return; }
    if ((el = t.closest("[data-rm]"))) { state.cart.splice(Number(el.getAttribute("data-rm")), 1); saveCart(); renderCart(); return; }
    if (t.closest("[data-close]")) { var ov = t.closest(".overlay"); if (ov) closeOv(ov.id); return; }
    if (t.classList && t.classList.contains("overlay")) closeOv(t.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") ["prodOv", "cartOv", "okOv"].forEach(closeOv);
  });
  var PANELS = { searchPanel: "searchBtn", colsPanel: "colsBtn" };
  function togglePanel(id) {
    var open = $(id).hidden;
    Object.keys(PANELS).forEach(function (k) {
      var show = k === id ? open : false, was = !$(k).hidden;
      $(k).hidden = !show;
      $(PANELS[k]).classList.toggle("act", show);
      $(PANELS[k]).setAttribute("aria-expanded", show ? "true" : "false");
      if (k === "searchPanel" && was && !show && state.q) { state.q = ""; $("q").value = ""; renderGrid(); }
    });
    if (id === "searchPanel" && open) setTimeout(function () { $("q").focus(); }, 50);
  }
  $("searchBtn").addEventListener("click", function () { togglePanel("searchPanel"); });
  $("colsBtn").addEventListener("click", function () { togglePanel("colsPanel"); });
  $("cols").addEventListener("click", function (e) {
    var b = e.target.closest("[data-n]"); if (!b) return;
    applyCols(b.getAttribute("data-n"), false);
    setTimeout(function () { if (!$("colsPanel").hidden) togglePanel("colsPanel"); }, 260);
  });
  window.addEventListener("online", function () { if (!state.loaded) refresh(true); });
  $("q").addEventListener("input", function () { state.q = this.value; renderGrid(); });
  $("cartBtn").addEventListener("click", function () { renderCart(); openOv("cartOv"); });
  $("pMinus").addEventListener("click", function () { if (state.qty > 1) $("pQty").textContent = --state.qty; });
  $("pPlus").addEventListener("click", function () { $("pQty").textContent = ++state.qty; });
  $("pAdd").addEventListener("click", function () { if (state.cur) { addToCart(state.cur.id, state.qty); closeOv("prodOv"); } });
  $("orderForm").addEventListener("submit", submitOrder);
  $("themeBtn").addEventListener("click", function () {
    var cur = document.documentElement.dataset.theme;
    if (!cur) cur = "light";
    var nx = cur === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = nx;
    try { localStorage.setItem("theme", nx); } catch (e) {}
  });

  // ---------- تشغيل ----------
  $("yr").textContent = new Date().getFullYear();
  try { localStorage.removeItem("cols"); } catch (e) {}
  applyCols(defaultCols(), false);
  state.cart = load("cart", []);
  var saved = load("contact", null);
  if (saved) { var f = $("orderForm"); f.phone.value = saved.phone || ""; f.address.value = saved.address || ""; f.customer_name.value = saved.name || ""; }
  var cached = load("bootstrap", null);
  if (cached) applyBootstrap(cached);
  renderCart();
  refresh(true);
  if (Number(CFG.REFRESH_SECONDS) > 0) {
    setInterval(function () { if (!document.hidden) refresh(true); }, Number(CFG.REFRESH_SECONDS) * 1000);
  }
})();
