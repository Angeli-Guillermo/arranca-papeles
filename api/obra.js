/**
 * Página corta por obra (/obra/<slug>) con sus propias etiquetas para compartir
 * (og:title, og:image...). Así, cuando el link va en un WhatsApp, se ve la foto
 * de ESA obra. Una persona que la abre va directo a la obra en la galería.
 */
var CUADROS = require("../assets/js/cuadros.js");

function slugOf(img) {
  return String(img).split("/").pop().replace(/^obra-/, "").replace(/\.jpe?g$/i, "");
}

function esc(v) {
  return String(v == null ? "" : v)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

module.exports = function (req, res) {
  var slug = String((req.query && req.query.slug) || "").toLowerCase();
  var obra = CUADROS.filter(function (c) { return slugOf(c.img) === slug; })[0];
  if (!obra) {
    res.statusCode = 302;
    res.setHeader("Location", "/#galeria");
    res.end();
    return;
  }
  var host = req.headers["x-forwarded-host"] || req.headers.host || "arranca-papeles.vercel.app";
  // En producción siempre el dominio público, aunque se entre por otro alias.
  var origin = process.env.VERCEL_ENV === "production"
    ? (process.env.SITE_URL || "https://arranca-papeles.vercel.app").replace(/\/$/, "")
    : "https://" + host;
  var pageUrl = origin + "/obra/" + slug;
  var imgUrl = origin + "/" + obra.img;
  var target = "/#obra-" + slug;
  var sold = obra.priceLabel === "Vendido";
  var desc = [obra.desc, obra.size, sold ? "Vendido" : (obra.price ? "US$ " + obra.price : "")]
    .filter(Boolean).join(" · ");
  var title = obra.title + " — Arranca Papeles";

  var html =
    '<!DOCTYPE html><html lang="es-AR"><head><meta charset="UTF-8" />' +
    '<meta name="viewport" content="width=device-width, initial-scale=1.0" />' +
    "<title>" + esc(title) + "</title>" +
    '<meta name="description" content="' + esc(desc) + '" />' +
    '<link rel="canonical" href="' + esc(pageUrl) + '" />' +
    '<meta property="og:type" content="article" />' +
    '<meta property="og:site_name" content="Arranca Papeles" />' +
    '<meta property="og:title" content="' + esc(title) + '" />' +
    '<meta property="og:description" content="' + esc(desc) + '" />' +
    '<meta property="og:url" content="' + esc(pageUrl) + '" />' +
    '<meta property="og:image" content="' + esc(imgUrl) + '" />' +
    '<meta property="og:image:alt" content="' + esc(obra.title) + '" />' +
    '<meta property="og:locale" content="es_AR" />' +
    '<meta name="twitter:card" content="summary_large_image" />' +
    "<script>location.replace(" + JSON.stringify(target) + ");</script>" +
    "</head><body>" +
    '<p><a href="' + esc(target) + '">Ver «' + esc(obra.title) + '» en Arranca Papeles</a></p>' +
    "</body></html>";

  res.statusCode = 200;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=0, s-maxage=3600");
  res.end(html);
};

module.exports.slugOf = slugOf;
