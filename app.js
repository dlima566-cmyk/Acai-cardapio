"use strict";
/* Cardápio Açaí & Cremes — versão fora da Muse (GitHub Pages).
   Config em config.json (editável pelo dono via painel com token do GitHub).
   Cliente não edita nada: sem token válido do dono, o GitHub recusa qualquer gravação. */

const REPO = { owner: "dlima566-cmyk", repo: "Acai-cardapio", branch: "main", path: "config.json" };

const DEFAULT_CONFIG = {
  storeName: "Açaí & Cremes da Casa",
  tagline: "Monte seu açaí do seu jeito: açaí, cremes e acompanhamentos no ponto certo.",
  whatsapp: "5500000000000",
  storeAddress: "Rua Exemplo, 123 – Centro (exemplo — troque pelo endereço real)",
  deliveryFee: 5, freeDeliveryAbove: 50,
  hours: "Todos os dias, das 14h às 22h",
  openingHours: { open: "14:00", close: "22:00", days: [0, 1, 2, 3, 4, 5, 6] },
  neighborhoods: [
    { id: "centro-exemplo", name: "Centro (exemplo)", fee: 3 },
    { id: "bairro-a-exemplo", name: "Bairro A (exemplo)", fee: 5 },
    { id: "bairro-b-exemplo", name: "Bairro B (exemplo)", fee: 7 },
    { id: "bairro-c-exemplo", name: "Bairro C (exemplo)", fee: 10 }
  ],
  sizes: [
    { id: "300ml", label: "300 ml", upToThree: 14.9, four: 21.9, all: 27.9 },
    { id: "500ml", label: "500 ml", upToThree: 19.9, four: 29.9, all: 37.8 },
    { id: "700ml", label: "700 ml", upToThree: 24.9, four: 36.9, all: 45.9 },
    { id: "1l", label: "1 litro", upToThree: 31.9, four: 46.9, all: 57.9 }
  ],
  bases: [], freeToppings: [], extras: [], cremes: []
};

/* ---------- lógica pura (testável) ---------- */
function money(v) { return "R$ " + Number(v || 0).toFixed(2).replace(".", ","); }

/* Até 3 bases = preço mais baixo; 4 bases = faixa do meio; 5+ (ou todas) = faixa maior. */
function cupBasePrice(size, baseCount) {
  if (!size || baseCount <= 0) return 0;
  if (baseCount <= 3) return size.upToThree;
  if (baseCount === 4) return size.four;
  return size.all;
}
function tierLabel(baseCount) {
  if (baseCount <= 0) return "";
  if (baseCount <= 3) return "Até 3 bases · preço mais baixo";
  if (baseCount === 4) return "4 bases";
  return "5 ou mais bases / todas";
}
/* Item pausado pelo dono = esgotado pro cliente (não selecionável/adicionável).
   Vale pra tudo que depende de estoque: bases, acompanhamentos, adicionais e cremes. */
function isPaused(item) { return !!(item && item.paused); }
function isBasePaused(b) { return isPaused(b); }
function availableBases(cfg) { return (cfg.bases || []).filter(b => !isPaused(b)); }
function pausedNamesIn(list, ids) {
  const set = new Set(ids || []);
  return (list || []).filter(x => set.has(x.id) && isPaused(x)).map(x => x.name);
}
function pausedBaseNamesIn(cfg, ids) { return pausedNamesIn(cfg.bases, ids); }
function cartSubtotal(cart) { return cart.reduce((s, i) => s + i.price * i.qty, 0); }
function neighborhoodOf(cfg, id) {
  return (cfg.neighborhoods || []).find(n => n.id === id) || null;
}
function deliveryFeeFor(cfg, subtotal, mode, neighborhoodId) {
  if (mode === "pickup" || subtotal <= 0) return 0;
  if (subtotal >= cfg.freeDeliveryAbove) return 0;
  const n = neighborhoodOf(cfg, neighborhoodId);
  return n ? Number(n.fee || 0) : cfg.deliveryFee;
}
/* Aberto/fechado pelo horário da loja (relógio do aparelho do cliente).
   days: 0=domingo ... 6=sábado. Fecha <= abre = vira a madrugada (ex.: 18h às 2h). */
function parseHHMM(str) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(str || "").trim());
  return m ? (+m[1]) * 60 + (+m[2]) : null;
}
function fmtHour(mins) {
  const h = Math.floor(mins / 60), m = mins % 60;
  return m ? h + "h" + String(m).padStart(2, "0") : h + "h";
}
function storeStatus(cfg, now) {
  const oh = cfg.openingHours || {};
  const open = parseHHMM(oh.open), close = parseHHMM(oh.close);
  if (open == null || close == null) return { open: true, label: "" };
  const days = Array.isArray(oh.days) && oh.days.length ? oh.days : [0, 1, 2, 3, 4, 5, 6];
  now = now || new Date();
  const t = now.getHours() * 60 + now.getMinutes();
  const day = now.getDay();
  const overnight = close <= open;
  let isOpen = false;
  if (!overnight) isOpen = days.includes(day) && t >= open && t < close;
  else if (t >= open) isOpen = days.includes(day);
  else if (t < close) isOpen = days.includes((day + 6) % 7); // madrugada pertence ao dia anterior
  if (isOpen) return { open: true, closesAt: close, label: "🟢 Aberto agora · fecha às " + fmtHour(close) };
  // próxima abertura (hoje ou nos próximos 7 dias)
  for (let add = 0; add <= 7; add++) {
    const d = (day + add) % 7;
    if (!days.includes(d)) continue;
    if (add === 0 && t >= open) continue;
    const when = add === 0 ? "hoje" : add === 1 ? "amanhã" : ["domingo","segunda","terça","quarta","quinta","sexta","sábado"][d];
    return { open: false, opensAt: open, opensWhen: when,
      label: "🔴 Fechado agora · abre " + (add <= 1 ? when + " " : when + " ") + "às " + fmtHour(open) };
  }
  return { open: false, opensAt: open, label: "🔴 Fechado agora · abre às " + fmtHour(open) };
}
/* Pagamento em dinheiro: informa se precisa de troco e pra quanto. */
function paymentLabel(info) {
  if (!info.payment) return "";
  if (info.payment !== "Dinheiro") return info.payment;
  if (!info.changeNeeded) return "Dinheiro (sem troco)";
  const v = Number(info.changeFor);
  return v > 0 ? "Dinheiro (troco para " + money(v) + ")" : "Dinheiro (precisa de troco)";
}
function parseChangeFor(raw) {
  const v = parseFloat(String(raw == null ? "" : raw).replace(/[^\d.,]/g, "").replace(",", "."));
  return isNaN(v) ? null : v;
}
/* Endereço da loja pra retirada + link "Como chegar" no Google Maps. */
function storeAddressOf(cfg) { return String((cfg && cfg.storeAddress) || "").trim(); }
function mapsUrl(cfg) {
  const addr = storeAddressOf(cfg);
  return addr ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(addr) : "";
}
function orderMessage(cfg, cart, info) {
  const sub = cartSubtotal(cart);
  const fee = deliveryFeeFor(cfg, sub, info.mode, info.neighborhoodId);
  const lines = ["Olá, " + cfg.storeName + "! Quero fazer um pedido:", ""];
  cart.forEach(i => {
    lines.push(i.qty + "x " + i.title + " — " + money(i.price * i.qty));
    if (i.desc) lines.push("   " + i.desc);
  });
  lines.push("", "Subtotal: " + money(sub));
  lines.push(info.mode === "pickup"
    ? "Retirada no local" + (storeAddressOf(cfg) ? ": " + storeAddressOf(cfg) : "")
    : "Entrega: " + (fee === 0 ? "grátis" : money(fee)));
  lines.push("Total: " + money(sub + fee), "");
  if (info.name) lines.push("Nome: " + info.name);
  if (info.mode !== "pickup" && info.address) lines.push("Endereço: " + info.address);
  if (info.mode !== "pickup" && info.neighborhoodName) lines.push("Bairro: " + info.neighborhoodName);
  if (info.payment) lines.push("Pagamento: " + paymentLabel(info));
  if (info.note) lines.push("Obs.: " + info.note);
  return lines.join("\n");
}
function whatsUrl(cfg, cart, info) {
  const num = String(cfg.whatsapp || "").replace(/\D/g, "");
  return "https://wa.me/" + num + "?text=" + encodeURIComponent(orderMessage(cfg, cart, info));
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { money, isPaused, isBasePaused, availableBases, pausedNamesIn, pausedBaseNamesIn, cupBasePrice, tierLabel, cartSubtotal, deliveryFeeFor, neighborhoodOf, parseHHMM, fmtHour, storeStatus, paymentLabel, parseChangeFor, orderMessage, whatsUrl, storeAddressOf, mapsUrl, DEFAULT_CONFIG, REPO };
}

/* ---------- app no navegador ---------- */
if (typeof document !== "undefined") {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let cfg = JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  let sel = { sizeId: "500ml", bases: new Set(), free: new Set(), extras: new Set() };
  let cart = [];
  let mode = "delivery";
  let owner = { token: "", sha: null, draft: null };

  function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.classList.remove("hidden");
    setTimeout(() => t.classList.add("hidden"), 3200);
  }
  const size = () => cfg.sizes.find(s => s.id === sel.sizeId) || cfg.sizes[0];
  const names = (list, set) => list.filter(x => set.has(x.id)).map(x => x.name);
  function cupPrice() {
    const extrasTotal = cfg.extras.filter(e => sel.extras.has(e.id) && !isPaused(e)).reduce((s, e) => s + e.price, 0);
    return cupBasePrice(size(), sel.bases.size) + extrasTotal;
  }

  function render() {
    // item que o dono pausou sai da seleção atual (não conta no preço)
    cfg.bases.forEach(b => { if (isPaused(b)) sel.bases.delete(b.id); });
    cfg.freeToppings.forEach(x => { if (isPaused(x)) sel.free.delete(x.id); });
    cfg.extras.forEach(x => { if (isPaused(x)) sel.extras.delete(x.id); });
    document.title = cfg.storeName + " — Cardápio";
    $("storeName").textContent = cfg.storeName;
    $("footerStore").textContent = cfg.storeName;
    $("tagline").textContent = cfg.tagline || "";
    $("hours").textContent = cfg.hours ? "🕐 " + cfg.hours : "";
    $("freeBadge").textContent = "Entrega grátis acima de " + money(cfg.freeDeliveryAbove);
    $("deliveryInfo").textContent = "Entrega com taxa por bairro — grátis em pedidos acima de " + money(cfg.freeDeliveryAbove) + ".";
    const addr = storeAddressOf(cfg);
    $("pickupInfo").innerHTML = "Retirada no local" + (addr ? ": <strong>" + esc(addr) + "</strong>" : "") +
      (addr ? ' · <a class="maps-link" href="' + esc(mapsUrl(cfg)) + '" target="_blank" rel="noopener">📍 Como chegar</a>' : "");
    updateOpenBadge();
    const nbSel = $("custNeighborhood");
    const nbAtual = nbSel.value;
    nbSel.innerHTML = (cfg.neighborhoods || []).map(n =>
      '<option value="' + esc(n.id) + '">' + esc(n.name) + " — " + money(n.fee) + "</option>").join("");
    if ((cfg.neighborhoods || []).some(n => n.id === nbAtual)) nbSel.value = nbAtual;

    $("sizes").innerHTML = cfg.sizes.map(s =>
      '<button type="button" class="size-btn' + (s.id === sel.sizeId ? " active" : "") + '" data-size="' + esc(s.id) + '" role="radio" aria-checked="' + (s.id === sel.sizeId) + '"><strong>' + esc(s.label) + "</strong><span>até 3 bases · " + money(s.upToThree) + "</span></button>").join("");
    document.querySelectorAll("[data-size]").forEach(b => b.onclick = () => { sel.sizeId = b.dataset.size; render(); });

    const s = size(), n = sel.bases.size;
    const rows = [["Até 3 bases", s.upToThree, n >= 1 && n <= 3], ["4 bases", s.four, n === 4], ["5 ou mais / todas", s.all, n >= 5]];
    $("priceTable").innerHTML = "<strong>Preços do " + esc(s.label) + "</strong>" + rows.map(r =>
      '<div class="' + (r[2] ? "now" : "") + '"><span>' + r[0] + (r[2] ? " · sua escolha" : "") + "</span><span>" + money(r[1]) + "</span></div>").join("");

    $("basesHint").textContent = n === 0
      ? "Até 3 bases pelo mesmo preço, o mais baixo. O valor só sobe a partir da 4ª base."
      : n < 3 ? "Você marcou " + n + (n === 1 ? " base" : " bases") + " — ainda cabem " + (3 - n) + " sem pagar nada a mais! 🎉"
      : n === 3 ? "3 bases pelo preço mais baixo! 🎉 A próxima base sobe o valor."
      : tierLabel(n) + " — " + money(cupBasePrice(s, n)) + " neste tamanho.";

    $("bases").innerHTML = cfg.bases.map(b => {
      if (isBasePaused(b))
        return '<button type="button" class="pick paused" data-base="' + esc(b.id) + '" disabled aria-disabled="true"><span class="dot">✕</span><span class="grow"><span class="name">' + esc(b.name) + '<span class="soldout">Esgotado hoje</span></span><br><span class="desc">Indisponível no momento — volta logo!</span></span></button>';
      return '<button type="button" class="pick' + (sel.bases.has(b.id) ? " active" : "") + '" data-base="' + esc(b.id) + '" aria-pressed="' + sel.bases.has(b.id) + '"><span class="dot">' + (sel.bases.has(b.id) ? "✓" : "") + '</span><span class="grow"><span class="name">' + esc(b.name) + (b.tag ? '<span class="tag">' + esc(b.tag) + "</span>" : "") + '</span><br><span class="desc">' + esc(b.desc || "") + "</span></span></button>";
    }).join("");
    document.querySelectorAll("[data-base]").forEach(b => b.onclick = () => {
      const base = cfg.bases.find(x => x.id === b.dataset.base);
      if (!base || isBasePaused(base)) return;
      sel.bases.has(b.dataset.base) ? sel.bases.delete(b.dataset.base) : sel.bases.add(b.dataset.base);
      render();
    });
    const avail = availableBases(cfg);
    const allBtn = $("allBasesBtn");
    allBtn.disabled = avail.length === 0;
    allBtn.textContent = avail.length && sel.bases.size === avail.length ? "✨ Limpar bases" : "✨ Quero todas as bases" + (avail.length < cfg.bases.length ? " disponíveis" : "");

    $("freeToppings").innerHTML = cfg.freeToppings.map(t => {
      if (isPaused(t))
        return '<button type="button" class="chip paused" data-free="' + esc(t.id) + '" disabled aria-disabled="true">' + esc(t.name) + '<span class="soldout">Esgotado hoje</span></button>';
      const on = sel.free.has(t.id);
      return '<button type="button" class="chip' + (on ? " active" : "") + '" data-free="' + esc(t.id) + '" ' + (!on && sel.free.size >= 3 ? "disabled" : "") + ">" + esc(t.name) + "</button>";
    }).join("");
    document.querySelectorAll("[data-free]").forEach(b => b.onclick = () => {
      const item = cfg.freeToppings.find(x => x.id === b.dataset.free);
      if (!item || isPaused(item)) return;
      sel.free.has(b.dataset.free) ? sel.free.delete(b.dataset.free) : sel.free.add(b.dataset.free);
      render();
    });

    $("extras").innerHTML = cfg.extras.map(e => {
      if (isPaused(e))
        return '<button type="button" class="pick paused" data-extra="' + esc(e.id) + '" disabled aria-disabled="true"><span class="dot">✕</span><span class="grow"><span class="name">' + esc(e.name) + '<span class="soldout">Esgotado hoje</span></span><br><span class="desc">Indisponível no momento — volta logo!</span></span><span class="price">+ ' + money(e.price) + "</span></button>";
      return '<button type="button" class="pick' + (sel.extras.has(e.id) ? " active" : "") + '" data-extra="' + esc(e.id) + '" aria-pressed="' + sel.extras.has(e.id) + '"><span class="dot">' + (sel.extras.has(e.id) ? "✓" : "") + '</span><span class="grow"><span class="name">' + esc(e.name) + '</span></span><span class="price">+ ' + money(e.price) + "</span></button>";
    }).join("");
    document.querySelectorAll("[data-extra]").forEach(b => b.onclick = () => {
      const item = cfg.extras.find(x => x.id === b.dataset.extra);
      if (!item || isPaused(item)) return;
      sel.extras.has(b.dataset.extra) ? sel.extras.delete(b.dataset.extra) : sel.extras.add(b.dataset.extra);
      render();
    });

    const baseNames = names(cfg.bases, sel.bases);
    $("cupTitle").textContent = "Açaí " + s.label + (n ? " · " + tierLabel(n) : "");
    $("cupDesc").textContent = n === 0 ? "Escolha pelo menos 1 base pra começar."
      : baseNames.join(" + ") +
        (sel.free.size ? " · grátis: " + names(cfg.freeToppings, sel.free).join(", ") : "") +
        (sel.extras.size ? " · adicionais: " + names(cfg.extras, sel.extras).join(", ") : "");
    $("cupPrice").textContent = money(cupPrice());
    $("addCupBtn").disabled = n === 0;

    const card = (item, kind) => {
      const paused = isPaused(item);
      return '<article class="item-card' + (paused ? " paused" : "") + '">' + ((window.MENU_IMAGES || {})[item.id] ? '<img class="item-img" loading="lazy" alt="' + esc(item.name) + '" src="' + window.MENU_IMAGES[item.id] + '">' : '<div class="item-emoji">' + esc(item.emoji || "🍧") + "</div>") +
        "<h3>" + esc(item.name) + (paused ? '<span class="soldout">Esgotado hoje</span>' : "") + "</h3><p>" + esc(paused ? "Indisponível no momento — volta logo!" : (item.desc || "")) +
        '</p><div class="item-foot"><span class="item-price">' + money(item.price) + '</span><button type="button" class="add-btn" data-add="' + kind + ":" + esc(item.id) + '"' + (paused ? ' disabled aria-disabled="true"' : "") + ">" + (paused ? "Esgotado hoje" : "Adicionar") + "</button></div></article>";
    };
    $("cremes").innerHTML = cfg.cremes.map(i => card(i, "cremes")).join("");
    document.querySelectorAll("[data-add]").forEach(b => b.onclick = () => {
      const [kind, id] = b.dataset.add.split(":");
      const item = cfg[kind].find(x => x.id === id);
      if (!item) return;
      if (isPaused(item)) { toast("⚠️ " + item.name + " esgotou hoje."); return; }
      addToCart({ title: item.name, desc: item.desc || "", price: item.price, itemRef: { kind, id: item.id } });
    });

    renderCart();
    renderSaved();
  }

  function addToCart(item) {
    const key = item.title + "|" + item.desc + "|" + item.price;
    const found = cart.find(i => i.key === key);
    if (found) found.qty++;
    else cart.push(Object.assign({ key, qty: 1 }, item));
    toast("Adicionado ao pedido 🛒");
    renderCart();
  }

  function info() {
    const payment = $("custPayment").value;
    const cash = payment === "Dinheiro";
    const nb = mode === "pickup" ? null : neighborhoodOf(cfg, $("custNeighborhood").value);
    return { name: $("custName").value.trim(), address: $("custAddress").value.trim(),
      neighborhoodId: nb ? nb.id : null, neighborhoodName: nb ? nb.name : "",
      payment, note: $("custNote").value.trim(), mode,
      changeNeeded: cash && $("custChangeNeeded").value === "sim",
      changeFor: cash ? parseChangeFor($("custChangeFor").value) : null };
  }

  /* Mostra "Precisa de troco?" só no dinheiro; avisa (sem travar) se o valor não cobre o total. */
  function updateChangeUI() {
    const cash = $("custPayment").value === "Dinheiro";
    const needed = cash && $("custChangeNeeded").value === "sim";
    $("changeWrap").classList.toggle("hidden", !cash);
    $("changeForWrap").classList.toggle("hidden", !needed);
    const hint = $("changeHint");
    const sub = cartSubtotal(cart);
    const total = sub + deliveryFeeFor(cfg, sub, mode, $("custNeighborhood").value);
    const v = parseChangeFor($("custChangeFor").value);
    let msg = "";
    if (needed && v != null && total > 0 && v < total)
      msg = "⚠️ Esse valor é menor que o total do pedido (" + money(total) + "). Confira o valor do troco, tá?";
    else if (needed && v != null && total > 0 && v > total)
      msg = "Troco de " + money(v - total) + " pra você. 👍";
    hint.textContent = msg;
    hint.classList.toggle("hidden", !msg);
  }

  function updateOpenBadge() {
    const st = storeStatus(cfg);
    const badge = $("openBadge");
    badge.textContent = st.label;
    badge.className = "status-badge " + (st.open ? "open" : "closed");
    badge.classList.toggle("hidden", !st.label);
    return st;
  }

  function renderCart() {
    const count = cart.reduce((s, i) => s + i.qty, 0);
    const sub = cartSubtotal(cart);
    $("cartFab").classList.toggle("hidden", count === 0);
    $("cartFabCount").textContent = count;
    $("cartFabTotal").textContent = money(sub);
    $("cartItems").innerHTML = cart.length === 0
      ? '<p class="muted">Seu carrinho está vazio. Monte um açaí ou escolha um creme da casa! 🍧</p>'
      : cart.map((i, idx) =>
        '<div class="cart-item"><div class="grow"><strong>' + esc(i.title) + '</strong><div class="desc">' + esc(i.desc) + '</div><div>' + money(i.price * i.qty) + '</div></div>' +
        '<div class="qty"><button type="button" data-dec="' + idx + '" aria-label="Diminuir">−</button><strong>' + i.qty + '</strong><button type="button" data-inc="' + idx + '" aria-label="Aumentar">+</button></div></div>').join("");
    document.querySelectorAll("[data-inc]").forEach(b => b.onclick = () => { cart[+b.dataset.inc].qty++; renderCart(); });
    document.querySelectorAll("[data-dec]").forEach(b => b.onclick = () => {
      const i = +b.dataset.dec; cart[i].qty--; if (cart[i].qty <= 0) cart.splice(i, 1); renderCart();
    });
    const fee = deliveryFeeFor(cfg, sub, mode, $("custNeighborhood").value);
    $("cartTotals").innerHTML =
      "<div><span>Subtotal</span><span>" + money(sub) + "</span></div>" +
      (mode === "pickup"
        ? "<div><span>Retirada no local</span><span>grátis</span></div>"
        : '<div><span>Entrega</span><span class="' + (fee === 0 && sub > 0 ? "free" : "") + '">' + (sub > 0 && fee === 0 ? "GRÁTIS 🎉" : money(fee)) + "</span></div>" +
          (sub > 0 && fee > 0 ? '<div class="muted"><span>Faltam ' + money(cfg.freeDeliveryAbove - sub) + " pra entrega grátis</span></div>" : "")) +
      '<div class="grand"><span>Total</span><span>' + money(sub + fee) + "</span></div>";
    const st = updateOpenBadge();
    const notice = $("closedNotice");
    notice.classList.toggle("hidden", st.open);
    if (!st.open) notice.textContent = "😴 Estamos fechados agora. Você pode montar seu pedido e salvar, mas o envio libera quando abrirmos: " + st.label.replace("🔴 Fechado agora · ", "") + ".";
    $("whatsBtn").disabled = cart.length === 0 || !st.open;
    $("copyBtn").disabled = cart.length === 0 || !st.open;
    $("whatsBtn").textContent = st.open ? "📲 Pedir pelo WhatsApp" : "😴 Fechado agora — volte no horário de abertura";
    $("saveOrderBtn").disabled = cart.length === 0;
    $("addressWrap").classList.toggle("hidden", mode === "pickup");
    const pickupAddr = storeAddressOf(cfg);
    $("pickupAddressWrap").classList.toggle("hidden", mode !== "pickup" || !pickupAddr);
    if (pickupAddr) {
      $("pickupAddressText").textContent = "🏪 Retirar em: " + pickupAddr;
      $("pickupMapsLink").href = mapsUrl(cfg);
    }
    $("neighborhoodWrap").classList.toggle("hidden", mode === "pickup");
    $("modeDelivery").classList.toggle("active", mode === "delivery");
    $("modePickup").classList.toggle("active", mode === "pickup");
    updateChangeUI();
  }

  /* ---------- pedido salvo no aparelho do cliente ---------- */
  const LS_ORDER = "acai:ultimo-pedido";
  function saveLastOrder() {
    if (!cart.length) return;
    try { localStorage.setItem(LS_ORDER, JSON.stringify({ cart, info: info(), savedAt: Date.now() })); } catch (e) {}
  }
  function loadLastOrder() {
    try { return JSON.parse(localStorage.getItem(LS_ORDER) || "null"); } catch (e) { return null; }
  }
  function renderSaved() {
    const saved = loadLastOrder();
    const box = $("savedOrder");
    if (!saved || !saved.cart || !saved.cart.length) { box.classList.add("hidden"); box.innerHTML = ""; return; }
    const total = cartSubtotal(saved.cart);
    box.classList.remove("hidden");
    box.innerHTML = "<h2>🔁 Seu pedido de sempre</h2><p class=\"muted\">" +
      saved.cart.map(i => i.qty + "x " + esc(i.title)).join(" · ") + " — " + money(total) + "</p>" +
      '<div class="row"><button type="button" id="repeatBtn" class="btn btn-primary">Pedir de novo</button>' +
      '<button type="button" id="forgetBtn" class="btn btn-ghost">Apagar pedido salvo</button></div>';
    $("repeatBtn").onclick = () => {
      const removedPaused = [];
      cart = [];
      saved.cart.forEach(orig => {
        const i = Object.assign({}, orig);
        if (i.itemRef && cfg[i.itemRef.kind]) {
          const ref = cfg[i.itemRef.kind].find(x => x.id === i.itemRef.id);
          if (!ref || isPaused(ref)) { removedPaused.push(ref ? ref.name : i.title); return; }
          i.title = ref.name; i.desc = ref.desc || ""; i.price = ref.price;
          i.key = i.title + "|" + i.desc + "|" + i.price;
        } else if (i.monte && Array.isArray(i.monte.baseIds)) {
          const gone = pausedBaseNamesIn(cfg, i.monte.baseIds)
            .concat(pausedNamesIn(cfg.freeToppings, i.monte.freeIds))
            .concat(pausedNamesIn(cfg.extras, i.monte.extraIds));
          if (gone.length) {
            removedPaused.push.apply(removedPaused, gone);
            const keptIds = i.monte.baseIds.filter(id => { const b = cfg.bases.find(x => x.id === id); return b && !isPaused(b); });
            if (!keptIds.length) return; // sem base disponível: item sai do pedido
            const sz = cfg.sizes.find(x => x.id === i.monte.sizeId) || size();
            const freeIds = (i.monte.freeIds || []).filter(id => cfg.freeToppings.some(x => x.id === id && !isPaused(x)));
            const extraIds = (i.monte.extraIds || []).filter(id => cfg.extras.some(x => x.id === id && !isPaused(x)));
            const extrasTotal = cfg.extras.filter(e => extraIds.includes(e.id)).reduce((sum, e) => sum + e.price, 0);
            i.monte = { sizeId: sz.id, baseIds: keptIds, freeIds, extraIds };
            i.title = "Açaí " + sz.label + " (" + tierLabel(keptIds.length).toLowerCase() + ")";
            i.desc = [names(cfg.bases, new Set(keptIds)).join(" + "),
              freeIds.length ? "grátis: " + names(cfg.freeToppings, new Set(freeIds)).join(", ") : "",
              extraIds.length ? "adicionais: " + names(cfg.extras, new Set(extraIds)).join(", ") : ""].filter(Boolean).join(" · ");
            i.price = cupBasePrice(sz, keptIds.length) + extrasTotal;
            i.key = i.title + "|" + i.desc + "|" + i.price;
          }
        } else {
          // pedido salvo antigo (sem estrutura): creme esgotado sai; nome esgotado sai da descrição
          const cremeGone = (cfg.cremes || []).find(c => isPaused(c) && i.title === c.name);
          if (cremeGone) { removedPaused.push(cremeGone.name); return; }
          if (i.desc) {
            [].concat(cfg.bases, cfg.freeToppings, cfg.extras).forEach(b => {
              if (isPaused(b) && i.desc.includes(b.name)) {
                removedPaused.push(b.name);
                i.desc = i.desc.split(b.name).join("").replace(/\s*\+\s*\+/g, " + ").replace(/^\s*\+\s*/, "").replace(/\s*\+\s*$/, "").replace(/,\s*,/g, ",").replace(/:\s*(·|$)/g, "$1").trim();
              }
            });
          }
        }
        cart.push(i);
      });
      const inf = saved.info || {};
      $("custName").value = inf.name || ""; $("custAddress").value = inf.address || "";
      $("custNote").value = inf.note || "";
      if (inf.payment) $("custPayment").value = inf.payment;
      $("custChangeNeeded").value = inf.changeNeeded ? "sim" : "nao";
      $("custChangeFor").value = inf.changeFor != null ? String(inf.changeFor).replace(".", ",") : "";
      if (inf.neighborhoodId && (cfg.neighborhoods || []).some(n => n.id === inf.neighborhoodId))
        $("custNeighborhood").value = inf.neighborhoodId;
      mode = inf.mode === "pickup" ? "pickup" : "delivery";
      renderCart(); openCart();
      if (removedPaused.length)
        toast("⚠️ " + Array.from(new Set(removedPaused)).join(", ") + " esgotou hoje e saiu do pedido. Confira antes de enviar!");
      else toast("Pedido carregado! É só confirmar 🍧");
    };
    $("forgetBtn").onclick = () => { try { localStorage.removeItem(LS_ORDER); } catch (e) {} renderSaved(); toast("Pedido salvo apagado."); };
  }

  function openCart() { $("cartOverlay").classList.remove("hidden"); document.body.style.overflow = "hidden"; }
  function closeCart() { $("cartOverlay").classList.add("hidden"); document.body.style.overflow = ""; }
  function resetToHome() {
    cart = [];
    sel = { sizeId: cfg.sizes.some(s => s.id === "500ml") ? "500ml" : (cfg.sizes[0] || {}).id, bases: new Set(), free: new Set(), extras: new Set() };
    closeCart(); render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- painel do dono (token do GitHub, só no aparelho dele) ---------- */
  const LS_TOKEN = "acai:dono-token";
  const ghHeaders = token => ({ "Authorization": "Bearer " + token, "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" });
  const contentsUrl = () => "https://api.github.com/repos/" + REPO.owner + "/" + REPO.repo + "/contents/" + REPO.path;
  const b64encode = str => btoa(unescape(encodeURIComponent(str)));
  const b64decode = str => decodeURIComponent(escape(atob(str.replace(/\n/g, ""))));

  async function ownerLogin(token) {
    const r = await fetch(contentsUrl() + "?ref=" + REPO.branch, { headers: ghHeaders(token) });
    if (r.status === 401 || r.status === 403) throw new Error("Chave recusada pelo GitHub. Confira se copiou a chave inteira e se ela tem permissão Contents: Read and write neste repositório.");
    if (r.status === 404) throw new Error("Não achei o cardápio no GitHub com essa chave. Confira se a chave foi criada para o repositório certo (" + REPO.owner + "/" + REPO.repo + ").");
    if (!r.ok) throw new Error("O GitHub respondeu com erro (" + r.status + "). Tente de novo em instantes.");
    const data = await r.json();
    const parsed = JSON.parse(b64decode(data.content));
    parsed.openingHours = Object.assign({}, DEFAULT_CONFIG.openingHours, parsed.openingHours || {});
    if (!Array.isArray(parsed.neighborhoods)) parsed.neighborhoods = JSON.parse(JSON.stringify(DEFAULT_CONFIG.neighborhoods));
    if (!String(parsed.storeAddress || "").trim()) parsed.storeAddress = DEFAULT_CONFIG.storeAddress;
    owner = { token, sha: data.sha, draft: parsed };
  }

  function numField(label, path, value, step) {
    return '<div class="owner-row single"><label>' + esc(label) + '<input type="number" min="0" step="' + (step || "0.10") + '" data-path="' + path + '" value="' + value + '"></label></div>';
  }
  function textField(label, path, value, placeholder) {
    return '<div class="owner-row single"><label>' + esc(label) + '<input type="text" data-path="' + path + '" value="' + esc(value) + '"' +
      (placeholder ? ' placeholder="' + esc(placeholder) + '"' : "") + "></label></div>";
  }
  const pauseBtn = (listName, i, item) =>
    '<button type="button" class="pause-btn' + (isPaused(item) ? " paused" : "") + '" data-pause="' + listName + ":" + i + '">' +
    (isPaused(item) ? "▶️ Despausar" : "⏸️ Pausar") + "</button>";
  const pauseHint = '<p class="hint">Acabou algum? Toque em <strong>Pausar</strong> que ele aparece como "Esgotado hoje" pro cliente. Quando voltar, toque em <strong>Despausar</strong>. Não esqueça de salvar no final.</p>';
  function namePriceRows(title, listName, items) {
    return "<div><h3>" + esc(title) + "</h3>" + pauseHint + '<div class="owner-grid">' + items.map((it, i) =>
      '<div class="owner-row"><label>Nome' + (isPaused(it) ? ' — <strong>pausado (esgotado)</strong>' : " — disponível") +
      '<input type="text" data-path="' + listName + "." + i + '.name" value="' + esc(it.name) + '"></label>' +
      '<label>Preço (R$)<input type="number" min="0" step="0.10" data-path="' + listName + "." + i + '.price" value="' + it.price + '"></label>' +
      pauseBtn(listName, i, it) + "</div>").join("") + "</div></div>";
  }
  function renderOwnerPanel() {
    const d = owner.draft;
    $("ownerFields").innerHTML =
      "<div><h3>Loja</h3><div class=\"owner-grid\">" +
        textField("Nome da loja", "storeName", d.storeName) +
        textField("WhatsApp (com DDI e DDD, só números)", "whatsapp", d.whatsapp) +
        textField("Frase de apresentação", "tagline", d.tagline || "") +
        textField("Horário", "hours", d.hours || "") +
        textField("Endereço da loja (retirada) — aparece pro cliente que escolhe retirar", "storeAddress", d.storeAddress || "", "Rua Exemplo, 123 – Centro") +
        numField("Taxa de entrega (R$)", "deliveryFee", d.deliveryFee) +
        numField("Entrega grátis acima de (R$)", "freeDeliveryAbove", d.freeDeliveryAbove) +
      "</div></div>" +
      "<div><h3>Horário de funcionamento (aberto/fechado automático)</h3><div class=\"owner-grid\">" +
        '<div class="owner-row"><label>Abre às<input type="time" data-path="openingHours.open" value="' + esc((d.openingHours || {}).open || "14:00") + '"></label>' +
        '<label>Fecha às<input type="time" data-path="openingHours.close" value="' + esc((d.openingHours || {}).close || "22:00") + '"></label></div>' +
        '<div class="owner-days">' + ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"].map((nome, i) =>
          '<label><input type="checkbox" data-day="' + i + '"' + (((d.openingHours || {}).days || []).includes(i) ? " checked" : "") + "> " + nome + "</label>").join("") + "</div>" +
        '<p class="hint">Fora desse horário o cliente vê o cardápio, mas não consegue enviar o pedido.</p>' +
      "</div></div>" +
      "<div><h3>Bairros de entrega e taxas (troque os exemplos pelos reais)</h3><div class=\"owner-grid\">" +
        (d.neighborhoods || []).map((n, i) =>
          '<div class="owner-row"><label>Bairro<input type="text" data-path="neighborhoods.' + i + '.name" value="' + esc(n.name) + '"></label>' +
          '<label>Taxa (R$)<input type="number" min="0" step="0.10" data-path="neighborhoods.' + i + '.fee" value="' + n.fee + '"></label></div>').join("") +
      "</div></div>" +
      "<div><h3>Tamanhos do açaí (preços por faixa de bases)</h3><div class=\"owner-grid\">" +
        d.sizes.map((s, i) =>
          '<div class="owner-row"><label>Tamanho<input type="text" data-path="sizes.' + i + '.label" value="' + esc(s.label) + '"></label>' +
          '<label>Até 3 bases (R$)<input type="number" min="0" step="0.10" data-path="sizes.' + i + '.upToThree" value="' + s.upToThree + '"></label></div>' +
          '<div class="owner-row"><label>4 bases (R$)<input type="number" min="0" step="0.10" data-path="sizes.' + i + '.four" value="' + s.four + '"></label>' +
          '<label>5+/todas (R$)<input type="number" min="0" step="0.10" data-path="sizes.' + i + '.all" value="' + s.all + '"></label></div>').join("") +
      "</div></div>" +
      "<div><h3>Bases (açaí e cremes do monte o seu)</h3>" + pauseHint + '<div class="owner-grid">' +
        d.bases.map((b, i) =>
          '<div class="owner-row"><label>Base ' + (i + 1) + (isPaused(b) ? ' — <strong>pausada (esgotada)</strong>' : " — disponível") +
          '<input type="text" data-path="bases.' + i + '.name" value="' + esc(b.name) + '"></label>' +
          pauseBtn("bases", i, b) + "</div>").join("") + "</div></div>" +
      "<div><h3>Acompanhamentos grátis</h3>" + pauseHint + '<div class="owner-grid">' +
        d.freeToppings.map((t, i) =>
          '<div class="owner-row"><label>Acompanhamento ' + (i + 1) + (isPaused(t) ? ' — <strong>pausado (esgotado)</strong>' : " — disponível") +
          '<input type="text" data-path="freeToppings.' + i + '.name" value="' + esc(t.name) + '"></label>' +
          pauseBtn("freeToppings", i, t) + "</div>").join("") + "</div></div>" +
      namePriceRows("Adicionais pagos", "extras", d.extras) +
      namePriceRows("Cremes da casa", "cremes", d.cremes);
    bindPauseButtons();
  }
  function bindPauseButtons() {
    document.querySelectorAll("#ownerFields [data-pause]").forEach(btn => btn.onclick = () => {
      owner.draft = collectDraft(); // preserva nomes/preços já digitados
      const [listName, idx] = btn.dataset.pause.split(":");
      const item = owner.draft[listName][+idx];
      item.paused = !item.paused;
      renderOwnerPanel();
      toast(item.paused ? "⏸️ " + item.name + " pausado. Salve pra valer pro cliente." : "▶️ " + item.name + " disponível de novo. Salve pra valer pro cliente.");
    });
  }
  function collectDraft() {
    const d = JSON.parse(JSON.stringify(owner.draft)); delete d.combos;
    document.querySelectorAll("#ownerFields [data-path]").forEach(inp => {
      const parts = inp.dataset.path.split(".");
      let obj = d;
      for (let i = 0; i < parts.length - 1; i++) obj = obj[parts[i]];
      const last = parts[parts.length - 1];
      obj[last] = inp.type === "number" ? parseFloat(inp.value || "0") : inp.value.trim();
    });
    const dayBoxes = document.querySelectorAll("#ownerFields [data-day]");
    if (dayBoxes.length) {
      d.openingHours = d.openingHours || {};
      d.openingHours.days = Array.from(dayBoxes).filter(b => b.checked).map(b => +b.dataset.day);
    }
    ["bases", "freeToppings", "extras", "cremes"].forEach(k => (d[k] || []).forEach(x => { x.paused = !!x.paused; }));
    d.whatsapp = String(d.whatsapp || "").replace(/\D/g, "");
    return d;
  }
  async function ownerSave() {
    const msg = $("ownerSaveMsg");
    const btn = $("ownerSaveBtn");
    btn.disabled = true; btn.textContent = "Salvando…";
    try {
      const draft = collectDraft();
      const r = await fetch(contentsUrl(), {
        method: "PUT", headers: Object.assign({ "Content-Type": "application/json" }, ghHeaders(owner.token)),
        body: JSON.stringify({ message: "Atualiza cardápio pelo painel do dono", branch: REPO.branch, sha: owner.sha,
          content: b64encode(JSON.stringify(draft, null, 2) + "\n") })
      });
      if (r.status === 409) throw new Error("O cardápio mudou em outro aparelho. Feche e abra a área do dono pra carregar a versão nova e tente de novo.");
      if (!r.ok) throw new Error("O GitHub recusou salvar (erro " + r.status + "). Confira a permissão da chave (Contents: Read and write).");
      const data = await r.json();
      owner.sha = data.content.sha; owner.draft = draft; cfg = draft;
      if (!cfg.sizes.some(s => s.id === sel.sizeId)) sel.sizeId = cfg.sizes[0].id;
      render();
      msg.textContent = "✅ Salvo! Já vale pra todos os clientes (pode levar 1–2 minutos pra aparecer no link).";
      msg.className = "ok";
    } catch (e) {
      msg.textContent = "⚠️ " + e.message; msg.className = "error";
    } finally {
      msg.classList.remove("hidden");
      btn.disabled = false; btn.textContent = "💾 Salvar alterações";
    }
  }

  /* ---------- eventos ---------- */
  function bind() {
    $("allBasesBtn").onclick = () => {
      const avail = availableBases(cfg);
      if (avail.length && sel.bases.size === avail.length) sel.bases.clear();
      else { sel.bases.clear(); avail.forEach(b => sel.bases.add(b.id)); }
      render();
    };
    $("addCupBtn").onclick = () => {
      const s = size();
      const descParts = [names(cfg.bases, sel.bases).join(" + ")];
      if (sel.free.size) descParts.push("grátis: " + names(cfg.freeToppings, sel.free).join(", "));
      if (sel.extras.size) descParts.push("adicionais: " + names(cfg.extras, sel.extras).join(", "));
      addToCart({ title: "Açaí " + s.label + " (" + tierLabel(sel.bases.size).toLowerCase() + ")", desc: descParts.join(" · "), price: cupPrice(),
        monte: { sizeId: s.id, baseIds: Array.from(sel.bases), freeIds: Array.from(sel.free), extraIds: Array.from(sel.extras) } });
      openCart();
    };
    $("cartFab").onclick = openCart;
    $("closeCartBtn").onclick = closeCart;
    $("cartOverlay").addEventListener("click", e => { if (e.target === $("cartOverlay")) closeCart(); });
    $("modeDelivery").onclick = () => { mode = "delivery"; renderCart(); };
    $("modePickup").onclick = () => { mode = "pickup"; renderCart(); };
    $("custNeighborhood").onchange = renderCart;
    $("custPayment").onchange = renderCart;
    $("custChangeNeeded").onchange = renderCart;
    $("custChangeFor").oninput = updateChangeUI;
    $("saveOrderBtn").onclick = () => { saveLastOrder(); renderSaved(); toast("Pedido salvo neste aparelho 💾"); };
    $("whatsBtn").onclick = () => {
      if (!cart.length) return;
      if (!storeStatus(cfg).open) { renderCart(); toast("Estamos fechados agora 😴 Volte no horário de abertura."); return; }
      saveLastOrder();
      window.open(whatsUrl(cfg, cart, info()), "_blank");
      resetToHome();
      toast("Pedido enviado pelo WhatsApp! 🍧");
    };
    $("copyBtn").onclick = async () => {
      if (!cart.length) return;
      if (!storeStatus(cfg).open) { renderCart(); toast("Estamos fechados agora 😴 Volte no horário de abertura."); return; }
      saveLastOrder(); renderSaved();
      try { await navigator.clipboard.writeText(orderMessage(cfg, cart, info())); toast("Pedido copiado! 📋"); }
      catch (e) { toast("Não consegui copiar neste aparelho."); }
    };
    $("shareBtn").onclick = async () => {
      const url = location.origin + location.pathname;
      const shareData = { title: cfg.storeName + " — Cardápio", text: "Peça seu açaí aqui 🍧 " + cfg.storeName, url };
      try {
        if (navigator.share) { await navigator.share(shareData); return; }
        throw new Error("sem share");
      } catch (e) {
        try { await navigator.clipboard.writeText(url); toast("Link do cardápio copiado! 📋"); }
        catch (e2) { toast(url); }
      }
    };
    setInterval(() => { updateOpenBadge(); if (!$("cartOverlay").classList.contains("hidden")) renderCart(); }, 60000);
    const openOwner = async () => {
      $("ownerOverlay").classList.remove("hidden"); document.body.style.overflow = "hidden";
      const saved = (() => { try { return localStorage.getItem(LS_TOKEN) || ""; } catch (e) { return ""; } })();
      if (saved && !owner.token) {
        $("ownerToken").value = saved;
        try { await ownerLogin(saved); showPanel(); }
        catch (e) { showLoginError(e.message); }
      }
    };
    const showPanel = () => { $("ownerLogin").classList.add("hidden"); $("ownerPanel").classList.remove("hidden"); renderOwnerPanel(); };
    const showLoginError = m => { const e = $("ownerLoginError"); e.textContent = "⚠️ " + m; e.classList.remove("hidden"); };
    $("ownerBtn").onclick = openOwner;
    if (location.hash === "#dono") openOwner();
    $("closeOwnerBtn").onclick = () => { $("ownerOverlay").classList.add("hidden"); document.body.style.overflow = ""; };
    $("ownerOverlay").addEventListener("click", e => { if (e.target === $("ownerOverlay")) $("closeOwnerBtn").click(); });
    $("ownerLoginBtn").onclick = async () => {
      const token = $("ownerToken").value.trim();
      if (!token) { showLoginError("Cole a sua chave de acesso primeiro."); return; }
      $("ownerLoginBtn").disabled = true; $("ownerLoginBtn").textContent = "Conferindo…";
      try {
        await ownerLogin(token);
        try { $("rememberToken").checked ? localStorage.setItem(LS_TOKEN, token) : localStorage.removeItem(LS_TOKEN); } catch (e) {}
        $("ownerLoginError").classList.add("hidden");
        showPanel();
      } catch (e) { showLoginError(e.message); }
      finally { $("ownerLoginBtn").disabled = false; $("ownerLoginBtn").textContent = "Entrar"; }
    };
    $("ownerSaveBtn").onclick = ownerSave;
    $("ownerLogoutBtn").onclick = () => {
      owner = { token: "", sha: null, draft: null };
      try { localStorage.removeItem(LS_TOKEN); } catch (e) {}
      $("ownerToken").value = "";
      $("ownerPanel").classList.add("hidden"); $("ownerLogin").classList.remove("hidden");
      toast("Você saiu. A chave foi apagada deste aparelho.");
    };
  }

  async function init() {
    if ((window.MENU_IMAGES || {}).hero) $("heroImg").src = window.MENU_IMAGES.hero;
    bind();
    try {
      const r = await fetch("config.json", { cache: "no-cache" });
      if (r.ok) cfg = Object.assign({}, DEFAULT_CONFIG, await r.json());
    } catch (e) { /* sem rede/config: usa o exemplo embutido */ }
    if (!cfg.sizes.some(s => s.id === sel.sizeId)) sel.sizeId = (cfg.sizes[0] || {}).id;
    render();
  }
  init();
}
