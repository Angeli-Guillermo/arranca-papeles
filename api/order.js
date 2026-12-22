/**
 * Recibe un pedido del checkout y le manda un email de aviso a la artista.
 * Variables de entorno necesarias en Vercel:
 *   RESEND_API_KEY   - API key de Resend
 *   ARTIST_EMAIL     - email donde llegan los avisos de pedido
 *   ORDER_FROM_EMAIL - opcional, remitente (default: pedidos@eltanodesign.com.ar)
 *   ARTIST_WHATSAPP  - opcional, número para el botón "Avisar por WhatsApp"
 *                      (solo dígitos, ej. 5491134141976; default: el número público del sitio)
 *   SITE_URL         - opcional, origen público para la foto del mail
 *                      (default: https://arranca-papeles.vercel.app)
 */
var CUADROS = require("../assets/js/cuadros.js");
var SHIPPING = require("../assets/js/shipping.js");
var CONTACT = require("../assets/js/contact.js");
var slugOf = require("./obra.js").slugOf;

// Anti-spam: un pedido real tarda más que esto en completarse.
var MIN_FILL_MS = 2500;
var MAX_FIELD = {
  buyerName: 120, buyerEmail: 160, buyerPhone: 40, notes: 1000,
  street: 160, city: 100, province: 60, country: 60, cp: 12,
};

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Método no permitido" });
    return;
  }

  var body = req.body || {};
  var obraTitle = body.obraTitle;
  var mode = String(body.mode || "");
  var addr = {
    street: String(body.street || "").trim(),
    city: String(body.city || "").trim(),
    province: String(body.province || "").trim(),
    country: String(body.country || "").trim(),
    cp: String(body.cp || "").trim(),
  };
  var buyerName = body.buyerName;
  var buyerEmail = body.buyerEmail;
  var buyerPhone = body.buyerPhone;
  var notes = body.notes;

  // Anti-spam: si el campo invisible viene completo o el formulario se llenó
  // en menos de MIN_FILL_MS, es un bot. Se responde "ok" sin mandar nada para
  // no darle pistas.
  var elapsed = Number(body.elapsedMs);
  if (body.website || (isFinite(elapsed) && elapsed < MIN_FILL_MS)) {
    res.status(200).json({ ok: true });
    return;
  }

  var needsAddress = mode === "domicilio" || mode === "internacional";
  var addressOk = !needsAddress || (addr.street && addr.city && addr.cp &&
    (mode === "internacional" ? addr.country : addr.province));
  if (!obraTitle || !mode || !buyerName || !buyerEmail || !addressOk) {
    res.status(400).json({ error: "Faltan datos obligatorios" });
    return;
  }

  var tooLong = Object.keys(MAX_FIELD).some(function (k) {
    return body[k] != null && String(body[k]).length > MAX_FIELD[k];
  });
  if (tooLong || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(buyerEmail))) {
    res.status(400).json({ error: "Revisá los datos del formulario" });
    return;
  }

  // Auditoría extrema (03-oct-2026, Codex): obraPrice/zoneLabel/shippingCost/
  // total venían directo del cliente y se mandaban tal cual al email de
  // aviso -- cualquiera que le pegue al endpoint puede anunciar una obra
  // inexistente, un precio falso o un total que no coincide con nada.
  // Nunca hubo demostrado un cobro fraudulento (el pago se coordina aparte,
  // esto es solo un aviso), pero no hay razón para confiar en datos
  // comerciales que el servidor puede validar él mismo contra el catálogo
  // real. obraTitle y zone (el id de la zona) siguen viniendo del cliente
  // para IDENTIFICAR qué pidió, pero el precio/envío/total que termina en el
  // email se arma siempre desde CUADROS/SHIPPING, nunca desde el body.
  var obra = CUADROS.filter(function (c) { return c.title === obraTitle; })[0];
  if (!obra) {
    res.status(400).json({ error: "Obra no encontrada en el catálogo" });
    return;
  }
  // La zona y el costo se calculan acá con las reglas de shipping.js, nunca
  // se toman del navegador.
  var zone = SHIPPING.zoneFor(mode, addr.province, addr.cp);
  if (!zone || (mode === "domicilio" && SHIPPING.provinces.indexOf(addr.province) === -1)) {
    res.status(400).json({ error: "Zona de envío no encontrada" });
    return;
  }

  var artistEmail = process.env.ARTIST_EMAIL;
  var resendKey = process.env.RESEND_API_KEY;
  var fromAddress = process.env.ORDER_FROM_EMAIL || "pedidos@eltanodesign.com.ar";

  if (!artistEmail || !resendKey) {
    res.status(500).json({ error: "Falta configurar el destino de notificaciones" });
    return;
  }

  var obraPrice = obra.price;
  var zoneLabel = zone.label;
  var shippingText =
    zone.price == null
      ? "a coordinar"
      : zone.price === 0
        ? "sin cargo"
        : "$" + zone.price.toLocaleString("es-AR");
  var total =
    zone.price == null
      ? "US$ " + obraPrice + " + envío a coordinar"
      : zone.price === 0
        ? "US$ " + obraPrice + " (retiro sin cargo)"
        : "US$ " + obraPrice + " + $" + zone.price.toLocaleString("es-AR") + " de envío";
  var addressText = needsAddress
    ? [addr.street, addr.city, mode === "internacional" ? "" : addr.province,
       "CP " + addr.cp, mode === "internacional" ? addr.country : ""]
        .filter(Boolean).join(", ")
    : "Retira en persona (se coordina)";
  var shippingLine = zone.price === 0
    ? zoneLabel
    : zone.price == null
      ? "a coordinar (zona " + zoneLabel + ")"
      : zoneLabel + " (" + shippingText + ")";

  // El body es JSON crudo enviado por el cliente (o por cualquiera que le
  // pegue al endpoint), así que todo campo se escapa antes de ir a HTML.
  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  var siteUrl = (process.env.SITE_URL || "https://arranca-papeles.vercel.app").replace(/\/$/, "");
  var imgUrl = siteUrl + "/" + obra.img;

  // WhatsApp del comprador: se arma un link para escribirle directo. Un número
  // argentino de 10 dígitos (ej. 11 5555 1234) se completa con +54 9.
  function buyerWaNumber(raw) {
    var d = String(raw || "").replace(/\D/g, "").replace(/^00/, "");
    if (!d) return null;
    if (d.indexOf("549") === 0 && d.length === 13) return d;
    // +54 sin el 9 de celular (ej. 54 11 5555 1234): se agrega el 9.
    if (d.indexOf("54") === 0 && d.length === 12) return "549" + d.slice(2);
    if (d.indexOf("54") === 0 && d.length > 12) return d;
    if (d.charAt(0) === "0") d = d.slice(1);
    if (d.length === 10) return "549" + d;
    return null;
  }
  var buyerWa = buyerWaNumber(buyerPhone);

  // Número legible: +54 9 11 5555-1234 (con otras áreas: +54 9 xxxxxxxxxx).
  function prettyWa(d) {
    if (!d) return null;
    if (d.length === 13 && d.indexOf("54911") === 0) {
      return "+54 9 11 " + d.slice(5, 9) + "-" + d.slice(9);
    }
    if (d.length === 13 && d.indexOf("549") === 0) return "+54 9 " + d.slice(3);
    return "+" + d;
  }

  // Nombre con iniciales en mayúscula ("guillermo angeli" -> "Guillermo Angeli").
  var buyerNameNice = String(buyerName).trim().replace(/\s+/g, " ").toLowerCase()
    .replace(/(^|[\s'-])(\S)/g, function (m, sep, ch) { return sep + ch.toUpperCase(); });
  var buyerWaHtml = buyerWa
    ? escapeHtml(prettyWa(buyerWa)) + ' — <a href="https://wa.me/' + buyerWa + '">escribirle por WhatsApp</a>'
    : escapeHtml(buyerPhone || "-");

  var html =
    "<h2>Nuevo pedido — Arranca Papeles</h2>" +
    '<p><img src="' + escapeHtml(imgUrl) + '" alt="' + escapeHtml(obra.title) +
      '" width="320" style="max-width:100%;height:auto;border:1px solid #ddd" /></p>' +
    "<p><strong>Obra:</strong> " + escapeHtml(obraTitle) + " (US$ " + escapeHtml(obraPrice) + ")</p>" +
    "<p><strong>Medida:</strong> " + escapeHtml(obra.size || "-") + "</p>" +
    "<p><strong>Envío:</strong> " + escapeHtml(shippingLine) + "</p>" +
    "<p><strong>Dirección de envío:</strong> " + escapeHtml(addressText) + "</p>" +
    "<p><strong>Total:</strong> " + escapeHtml(total) + "</p>" +
    "<hr/>" +
    "<p><strong>Nombre y apellido:</strong> " + escapeHtml(buyerNameNice) + "</p>" +
    "<p><strong>Email:</strong> " + escapeHtml(buyerEmail) + "</p>" +
    "<p><strong>WhatsApp:</strong> " + buyerWaHtml + "</p>" +
    "<p><strong>Notas:</strong> " + escapeHtml(notes || "-") + "</p>";

  try {
    var r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + resendKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress,
        to: artistEmail,
        reply_to: buyerEmail,
        subject: "Nuevo pedido: " + obraTitle,
        html: html,
      }),
    });

    if (!r.ok) {
      // El detalle de Resend va al log de Vercel, no al navegador del
      // comprador (puede incluir info de la cuenta/dominio de Resend).
      var errText = await r.text().catch(function () { return ""; });
      console.error("[api/order] Resend devolvió error:", r.status, errText);
      res.status(502).json({ error: "No se pudo enviar la notificación" });
      return;
    }

    // Link para que el comprador le avise también por WhatsApp, con el pedido ya escrito.
    var waNumber = String(process.env.ARTIST_WHATSAPP || CONTACT.whatsapp).replace(/\D/g, "");
    // Mensaje prolijo para WhatsApp: saludo, datos de la obra y datos del comprador,
    // en texto común (sin asteriscos).
    var lines = [
      "¡Hola Arranca Papeles! Acabo de hacer un pedido en la web.",
      "",
      "Obra: " + obra.title,
    ];
    if (obra.size) lines.push("Medida: " + obra.size);
    lines.push("Precio: US$ " + obraPrice);
    lines.push("Envío: " + shippingLine);
    lines.push("Dirección: " + addressText);
    lines.push("Total: " + total);
    lines.push("", "Mis datos");
    lines.push("Nombre y apellido: " + buyerNameNice);
    lines.push("Email: " + String(buyerEmail).trim());
    if (buyerPhone) lines.push("WhatsApp: " + (buyerWa ? prettyWa(buyerWa) : String(buyerPhone).trim()));
    if (notes) lines.push("Notas: " + String(notes).trim());
    // Link a la obra en su propio renglón al final: WhatsApp muestra la foto de la obra.
    var host = req.headers && (req.headers["x-forwarded-host"] || req.headers.host);
    // En producción siempre el dominio público; en vista previa, la dirección de la prueba.
    var base = process.env.VERCEL_ENV === "production" || !host ? siteUrl : "https://" + host;
    var obraUrl = base + "/obra/" + slugOf(obra.img);
    lines.push("", "Ver la obra: " + obraUrl);
    var waText = lines.join("\n");
    var whatsapp = "https://wa.me/" + waNumber + "?text=" + encodeURIComponent(waText);

    res.status(200).json({ ok: true, whatsapp: whatsapp });
  } catch (err) {
    console.error("[api/order] Error enviando el aviso de pedido:", err);
    res.status(500).json({ error: "Error interno" });
  }
};
