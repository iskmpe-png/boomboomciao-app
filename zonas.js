/* ---- Zona de trabajo: Cocina o Barra ----
   Cada persona elige arriba con qué zona trabaja. Las listas de platos, elaboraciones,
   productos, inventario, sala, ingeniería y comparar enseñan solo esa zona; «Todo» lo junta. */
const ZONATXT = { cocina: 'Cocina', barra: 'Barra', sala: 'Sala', '': 'Todo' };
/* ---- De qué zona es cada cosa ----
   En «Todo» se ve todo; en una zona, solo lo suyo. La sala, además, consulta toda la carta. */
const verZona = (z) => !area || z === area;
/* La zona de quien lo apuntó, para lo guardado antes de separar las zonas */
function zonaDeQuien(por) {
  const m = miembros.find((x) => x.user_id === por);
  return m && ZONAS_INV.indexOf(m.area) >= 0 ? m.area : '';
}
/* La zona de lo que se apunta ahora: la de la persona, si es de una sola; si no, la elegida arriba */
const zonaNueva = () => area || (miArea() !== 'todas' ? miArea() : 'cocina');
const zonaDeMerma = (m) => {
  if (m.area) return m.area;
  const x = prod(m.productoId) || (m.platoId ? idx().pl.get(m.platoId) : null);
  return x ? areaDe(x) : zonaDeQuien(m.por) || 'cocina';
};
const zonaDeAppcc = (a) => a.area || zonaDeQuien(a.por) || 'cocina';
function zonaDePedido(p) {
  const c = {};
  p.lineas.forEach((l) => {
    const x = prod(l.productoId);
    if (x) c[areaDe(x)] = (c[areaDe(x)] || 0) + 1;
  });
  return mayorZona(c) || zonaProveedor(p.proveedor) || zonaDeQuien(p.por) || 'cocina';
}
/* Un menú se ve donde se ven sus platos */
const verMenu = (e) => !area || area === 'sala' || !e.platos.length || e.platos.some((x) => { const p = plato(x.id); return p && enArea(p); });
/* Un proveedor se ve en las zonas donde tiene productos o compras; si aún no tiene, en todas */
function verProveedor(nombre) {
  if (!area) return true;
  const n = norm(nombre),
    z = new Set();
  S.productos.forEach((p) => norm(p.proveedor) === n && z.add(areaDe(p)));
  S.compras.forEach((c) => norm(c.proveedor) === n && z.add(zonaDeCompra(c)));
  return !z.size || z.has(area);
}
$('area-sel').value = area;
$('area-sel').addEventListener('change', (e) => {
  area = e.target.value;
  mem('bbc.area', area);
  selFin();
  grp = '';
  fil.carta = fil.precios = fil.inv = '';
  invSel = '';
  Object.keys(lim).forEach((k) => (lim[k] = Math.min(lim[k], 50)));
  if (abierta) abierta = false;
  pintar();
  toast('Zona: ' + ZONATXT[area] + (area && area !== 'sala' ? '. Lo nuevo que crees irá a ' + ZONATXT[area] + '.' : '.'));
});
