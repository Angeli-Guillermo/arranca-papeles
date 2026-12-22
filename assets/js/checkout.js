/* Modal de compra: arma el pedido y lo manda a /api/order. */
(function () {
  "use strict";

  var modal = document.getElementById("checkoutModal");
  if (!modal) return;

  var closeBtn = document.getElementById("checkoutClose");
  var imgEl = document.getElementById("checkoutImg");
  var titleEl = document.getElementById("checkoutTitle");
  var priceEl = document.getElementById("checkoutPrice");
  var modeSelect = document.getElementById("checkoutMode");
  var addressBox = document.getElementById("checkoutAddress");
  var streetEl = document.getElementById("checkoutStreet");
  var cityEl = document.getElementById("checkoutCity");
  var provinceEl = document.getElementById("checkoutProvince");
  var provinceWrap = document.getElementById("checkoutProvinceWrap");
  var countryEl = document.getElementById("checkoutCountry");
  var countryWrap = document.getElementById("checkoutCountryWrap");
  var cpEl = document.getElementById("checkoutCp");
  var zoneNote = document.getElementById("checkoutZoneNote");
  var totalEl = document.getElementById("checkoutTotal");
  var form = document.getElementById("checkoutForm");
  var submitBtn = document.getElementById("checkoutSubmit");
  var statusEl = document.getElementById("checkoutStatus");
  var current = null;
  var lastFocused = null;
  // Auditoría extrema (03-oct-2026, Codex): se puede mandar el pedido A,
  // cerrar el modal y abrir el B mientras A sigue pendiente -- sin esto, la
  // respuesta de A llegaba tarde y pisaba el modal de B (lo cerraba y
  // mostraba "¡Pedido recibido!" aunque B nunca se haya enviado). Cada
  // apertura del modal invalida cualquier submit anterior todavía en vuelo.
  var openToken = 0;
  var openedAt = 0;

  function S() {
    return window.SHIPPING || { zones: [], modes: [], provinces: [] };
  }

  function money(n) {
    return "$" + Number(n).toLocaleString("es-AR");
  }

  function fillSelect(sel, items, placeholder) {
    sel.innerHTML = "";
    if (placeholder) {
      var ph = document.createElement("option");
      ph.value = "";
      ph.textContent = placeholder;
      sel.appendChild(ph);
    }
    items.forEach(function (it) {
      var opt = document.createElement("option");
      opt.value = it.id != null ? it.id : it;
      opt.textContent = it.label != null ? it.label : it;
      sel.appendChild(opt);
    });
  }

  function populateOptions() {
    fillSelect(modeSelect, S().modes);
    fillSelect(provinceEl, S().provinces, "Elegí la provincia");
  }

  // Zona según la entrega y la dirección (las reglas y tarifas están en shipping.js).
  function currentZone() {
    return S().zoneFor ? S().zoneFor(modeSelect.value, provinceEl.value, cpEl.value) : null;
  }

  function updateAddressFields() {
    var mode = modeSelect.value;
    var needsAddress = mode !== "retiro";
    var intl = mode === "internacional";
    addressBox.hidden = !needsAddress;
    provinceWrap.hidden = intl;
    countryWrap.hidden = !intl;
    streetEl.required = needsAddress;
    cityEl.required = needsAddress;
    cpEl.required = needsAddress;
    provinceEl.required = needsAddress && !intl;
    countryEl.required = intl;
  }

  function updateTotals() {
    if (!current) return;
    updateAddressFields();
    var zone = currentZone();
    if (!zone) {
      zoneNote.textContent = S().showPrices
        ? (modeSelect.value === "domicilio" && provinceEl.value === "Buenos Aires"
            ? "Completá el código postal para calcular el envío."
            : "Elegí la provincia para calcular el envío.")
        : "Envío a coordinar: después del pedido te pasamos el costo para tu dirección.";
      totalEl.textContent = "US$ " + current.price + " + envío";
      return;
    }
    if (zone.price == null) {
      zoneNote.textContent = "Envío a coordinar: después del pedido te pasamos el costo para tu dirección.";
    } else {
      var shipText = zone.price === 0 ? "sin cargo" : money(zone.price);
      zoneNote.textContent = "Envío " + zone.label + ": " + shipText + ". " + (zone.note || "");
    }
    if (zone.price == null) {
      totalEl.textContent = "US$ " + current.price + " + envío a coordinar";
    } else if (zone.price === 0) {
      totalEl.textContent = "US$ " + current.price + " (retiro sin cargo)";
    } else {
      totalEl.textContent = "US$ " + current.price + " + " + money(zone.price) + " de envío";
    }
  }

  function resetForm() {
    form.hidden = false;
    form.reset();
    statusEl.hidden = true;
    statusEl.textContent = "";
    submitBtn.disabled = false;
    submitBtn.textContent = "Confirmar pedido";
  }

  function openCheckout(cuadro) {
    openToken++;
    openedAt = Date.now();
    current = cuadro;
    lastFocused = document.activeElement;
    imgEl.src = cuadro.img;
    imgEl.alt = cuadro.title;
    titleEl.textContent = cuadro.title;
    priceEl.textContent = "US$ " + cuadro.price;
    populateOptions();
    resetForm();
    updateTotals();
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    var nameInput = document.getElementById("checkoutName");
    if (nameInput) nameInput.focus();
  }

  function closeCheckout() {
    modal.hidden = true;
    document.body.style.overflow = "";
    if (lastFocused) lastFocused.focus();
  }

  [modeSelect, provinceEl].forEach(function (el) { el.addEventListener("change", updateTotals); });
  [cpEl, countryEl].forEach(function (el) { el.addEventListener("input", updateTotals); });
  closeBtn.addEventListener("click", closeCheckout);
  modal.addEventListener("click", function (e) {
    if (e.target === modal) closeCheckout();
  });
  document.addEventListener("keydown", function (e) {
    if (!modal.hidden && e.key === "Escape") closeCheckout();
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var zone = currentZone();
    if (!current) return;
    if (!zone) {
      zoneNote.textContent = "Completá la provincia y el código postal.";
      return;
    }

    var payload = {
      obraTitle: current.title,
      obraImg: current.img,
      obraPrice: current.price,
      mode: modeSelect.value,
      street: streetEl.value,
      city: cityEl.value,
      province: modeSelect.value === "internacional" ? "" : provinceEl.value,
      country: modeSelect.value === "internacional" ? countryEl.value : "Argentina",
      cp: cpEl.value,
      total: totalEl.textContent,
      buyerName: document.getElementById("checkoutName").value,
      buyerEmail: document.getElementById("checkoutEmail").value,
      buyerPhone: document.getElementById("checkoutPhone").value,
      notes: document.getElementById("checkoutNotes").value,
      // Anti-spam: campo invisible (lo completan solo los bots) y tiempo desde que se abrió el pedido.
      website: (document.getElementById("checkoutWebsite") || {}).value || "",
      elapsedMs: Date.now() - openedAt,
    };

    submitBtn.disabled = true;
    submitBtn.textContent = "Enviando...";

    var myToken = openToken;

    fetch("/api/order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
      .then(function (r) {
        return r.json().then(function (data) {
          return { ok: r.ok, data: data };
        });
      })
      .then(function (result) {
        if (myToken !== openToken) return; // se abrió otro pedido mientras este estaba en vuelo
        if (!result.ok) throw new Error((result.data && result.data.error) || "Error");
        form.hidden = true;
        submitBtn.disabled = true;
        submitBtn.textContent = "Pedido enviado";
        statusEl.hidden = false;
        statusEl.textContent =
          "¡Pedido recibido! Te vamos a escribir por email o WhatsApp para coordinar el pago en dólares" +
          (zone.price == null ? " y pasarte el costo del envío." : zone.price === 0 ? " y coordinar el retiro." : " y confirmar el envío.");
        // Aviso opcional por WhatsApp: abre un chat con la artista con el pedido ya escrito.
        if (result.data && result.data.whatsapp) {
          var wa = document.createElement("a");
          wa.className = "btn btn-primary checkout-wa";
          wa.href = result.data.whatsapp;
          wa.target = "_blank";
          wa.rel = "noopener";
          wa.textContent = "Avisar por WhatsApp";
          statusEl.appendChild(document.createElement("br"));
          statusEl.appendChild(wa);
        }
      })
      .catch(function () {
        if (myToken !== openToken) return; // se abrió otro pedido mientras este estaba en vuelo
        statusEl.hidden = false;
        statusEl.textContent =
          "No pudimos enviar el pedido. Escribinos directo por WhatsApp o Instagram, por favor.";
        submitBtn.disabled = false;
        submitBtn.textContent = "Confirmar pedido";
      });
  });

  window.ArrancaCheckout = { open: openCheckout };
})();
