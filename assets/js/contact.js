/* Datos de contacto públicos de la artista, usados por la galería y el checkout. */
var CONTACT = {
  // Número público de WhatsApp de Arranca Papeles (el mismo del botón de contacto).
  whatsapp: "5491134141976",
};

function waLink(text) {
  return "https://wa.me/" + CONTACT.whatsapp + "?text=" + encodeURIComponent(text);
}

if (typeof window !== "undefined") {
  window.CONTACT = CONTACT;
  window.waLink = waLink;
}
if (typeof module !== "undefined" && module.exports) module.exports = CONTACT;
