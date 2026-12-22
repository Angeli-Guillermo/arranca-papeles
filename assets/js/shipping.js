/**
 * Envíos — TODAS las tarifas se editan acá (un solo lugar).
 * price en pesos argentinos (ARS); null = "a coordinar" (sin monto fijo).
 * Las tarifas actuales son de ejemplo: AJUSTAR con las reales de Andrea.
 */
var SHIPPING = {
  // false = no se muestran montos: el envío a domicilio e internacional figura
  // "a coordinar" en el sitio, el mail y el WhatsApp. Pasar a true cuando
  // Andrea confirme el correo y las tarifas reales de abajo.
  showPrices: false,

  zones: [
    {
      id: "caba-gba",
      label: "CABA / GBA",
      price: 6000,
      note: "Envío en moto a domicilio.",
    },
    {
      id: "interior",
      label: "Interior de Argentina",
      price: 9500,
      note: "Correo Argentino o Andreani, a domicilio.",
    },
    {
      id: "retiro",
      label: "Retiro sin cargo",
      price: 0,
      note: "Coordinamos el retiro sin cargo por WhatsApp o email.",
    },
    {
      id: "internacional",
      label: "Internacional",
      price: null,
      note: "Consultar costos de envío — el trámite de exportación de la obra (Ley 24.633) se coordina caso por caso.",
    },
  ],

  // Cómo se entrega: a domicilio en Argentina, retiro o internacional.
  modes: [
    { id: "domicilio", label: "Envío a domicilio en Argentina" },
    { id: "retiro", label: "Retiro sin cargo" },
    { id: "internacional", label: "Envío internacional" },
  ],

  provinces: [
    "Ciudad Autónoma de Buenos Aires", "Buenos Aires", "Catamarca", "Chaco", "Chubut",
    "Córdoba", "Corrientes", "Entre Ríos", "Formosa", "Jujuy", "La Pampa", "La Rioja",
    "Mendoza", "Misiones", "Neuquén", "Río Negro", "Salta", "San Juan", "San Luis",
    "Santa Cruz", "Santa Fe", "Santiago del Estero", "Tierra del Fuego", "Tucumán",
  ],

  // Códigos postales (4 números) que se toman como CABA / GBA.
  // CABA: 1000-1499. Conurbano bonaerense: 1600-1899.
  cabaGbaRanges: [[1000, 1499], [1600, 1899]],
};

function cpNumber(cp) {
  // Acepta "1706" o el formato nuevo "B1706ABC": usa los 4 números.
  var m = String(cp || "").match(/\d{4}/);
  return m ? parseInt(m[0], 10) : null;
}

/**
 * Devuelve la zona de envío según cómo se entrega y la dirección, o null si
 * falta un dato para saberlo (por ejemplo, el código postal en Buenos Aires).
 */
SHIPPING.zoneFor = function (mode, province, cp) {
  var byId = function (id) {
    return SHIPPING.zones.filter(function (z) { return z.id === id; })[0] || null;
  };
  if (mode === "retiro") return byId("retiro");
  if (mode === "internacional") return byId("internacional");
  if (mode !== "domicilio") return null;
  if (!province) return null;
  if (province === "Ciudad Autónoma de Buenos Aires") return withPricePolicy(byId("caba-gba"));
  if (province !== "Buenos Aires") return withPricePolicy(byId("interior"));
  var n = cpNumber(cp);
  if (n == null) return null;
  var inGba = SHIPPING.cabaGbaRanges.some(function (r) { return n >= r[0] && n <= r[1]; });
  return withPricePolicy(byId(inGba ? "caba-gba" : "interior"));
};

// Mientras showPrices sea false, las zonas con envío pago salen "a coordinar"
// (precio null). El retiro sin cargo no cambia.
function withPricePolicy(zone) {
  if (!zone || SHIPPING.showPrices || !zone.price) return zone;
  var copy = {};
  for (var k in zone) copy[k] = zone[k];
  copy.price = null;
  return copy;
}

// Auditoría extrema (03-oct-2026, Codex): api/order.js necesita las zonas
// reales para validar el envío en vez de confiar en lo que mande el cliente.
if (typeof window !== "undefined") window.SHIPPING = SHIPPING;
if (typeof module !== "undefined" && module.exports) module.exports = SHIPPING;
