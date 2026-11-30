/* ---- Cajas (barra) ----
   Lo que se compra por cajas se reparte: precio de la caja ÷ unidades que trae = precio por unidad.
   Debajo, en pequeño, los litros y el precio por litro. Si el producto de Precios va en litros, la
   línea se guarda en litros (para que cuadren compras y consumo), pero se enseña igual por unidad. */
const numCaja = (v) => Math.max(0, Math.round(Number(v) || 0));
const cuantasCajas = (c) => fNum(c, 2) + (c === 1 ? ' caja' : ' cajas');
const precioPorUnidad = (precio, n) => (n > 0 ? precio / n : 0);
const precioPorLitro = (precio, n, ml) => (n > 0 && ml > 0 ? precio / ((n * ml) / 1000) : 0);
/* Lo que dice el texto: «24x33cl», «Caja 24x33cl», «caja de 24», «pack 6 botellas» → { n, ml } */
function cajaDe(texto) {
  const t = String(texto || '').toLowerCase();
  let m = /(\d{1,3})\s*(?:x|×|\*)\s*(\d+(?:[.,]\d+)?)\s*(cl|ml|litros?|ltr|lts?|l)(?![a-zñ])/.exec(t);
  if (m) {
    const n = Number(m[1]),
      ml = numF(m[2]) * FMT_U[m[3]][1];
    if (n > 1 && ml > 0) return { n: n, ml: ml };
  }
  m = /\b(?:caja|cj|pack)\.?\s*(?:de\s*)?(\d{1,3})\b(?!\s*(?:cl|ml|l|kg|g)\b)/.exec(t) || /\b(\d{1,3})\s*(?:uds?|und|unid|unidades|botellas|latas)\b/.exec(t);
  if (!m || !(Number(m[1]) > 1)) return null;
  const c = contenidoDe(t);
  return { n: Number(m[1]), ml: c && c.u === 'l' && !c.pack ? c.c : 0 };
}
/* ---- En la revisión del albarán ---- */
/* Cantidad, unidad y precio de una línea que va por cajas */
function aplicarCaja(l) {
  const k = l.caja;
  if (!k) return;
  const p = prodDeLinea(l),
    n = k.n > 0 ? k.n : 1,
    litros = !!(p && p.unidad === 'l' && k.n > 0 && k.ml > 0);
  l.unidad = litros ? 'l' : 'ud';
  l.cantidad = r3(litros ? (k.cajas * n * k.ml) / 1000 : k.cajas * n);
  l.precio = r3(litros ? precioPorLitro(k.precio, n, k.ml) : k.precio / n);
  delete l.conv;
  l.alt = null;
}
function cajaNotaHTML(k) {
  if (!(k.n > 0)) return '<span class="hint" style="color:var(--warn)">Escribe cuántas unidades trae la caja para dividir el precio.</span>';
  const pl = precioPorLitro(k.precio, k.n, k.ml);
  return (
    '<span class="hint sc-conv">' + cuantasCajas(k.cajas) + ' de ' + k.n + ' ud a ' + fEur.format(k.precio) + ' la caja → <b>' + fEurN.format(precioPorUnidad(k.precio, k.n)) + ' por unidad</b></span>' +
    (pl ? '<small class="caja-l">En litros: ' + fNum((k.cajas * k.n * k.ml) / 1000, 2) + ' L · ' + fEur.format(pl) + '/L</small>' : '')
  );
}
const campoCaja = (id, attr, etiqueta, valor, ejemplo) =>
  '<div class="field"><label for="' + id + '">' + etiqueta + '</label><input class="num" id="' + id + '" ' + attr + ' type="text" inputmode="decimal" placeholder="' + ejemplo + '" value="' + esc(valor ? show(valor) : '') + '"></div>';
/* Lo que se enseña de una línea guardada */
const cajaLineaHTML = (k) =>
  '<small class="caja-l">' + cuantasCajas(k.cajas) + ' de ' + k.n + ' · ' + fEur.format(k.precio) + '/caja · ' + fEurN.format(precioPorUnidad(k.precio, k.n)) + '/ud' +
  (k.ml > 0 ? ' · ' + fNum((k.cajas * k.n * k.ml) / 1000, 2) + ' L a ' + fEur.format(precioPorLitro(k.precio, k.n, k.ml)) + '/L' : '') + '</small>';
/* ---- En Precios ---- */
/* Cuántas unidades del precio (ud o litros) hay en una caja de ese producto */
const porCaja = (p) => (!p.caja || !(p.caja.n > 0) ? 0 : p.unidad === 'ud' ? p.caja.n : p.unidad === 'l' && p.caja.ml > 0 ? (p.caja.n * p.caja.ml) / 1000 : 0);
const precioCaja = (p) => p.precio * porCaja(p);
function cajaProdHTML(p) {
  const pc = precioCaja(p);
  if (!p.caja || !(p.caja.n > 1)) return '';
  const pl = precioPorLitro(pc, p.caja.n, p.caja.ml);
  return (
    '<small class="caja-l">Caja de ' + p.caja.n +
    (pc ? ': ' + fEur.format(pc) + ' · ' + fEurN.format(precioPorUnidad(pc, p.caja.n)) + '/ud' + (pl ? ' · ' + fEur.format(pl) + '/L' : '') : '') +
    '</small>'
  );
}
/* El precio de caja que se está tecleando, para no perderlo al corregir las unidades (no se guarda) */
const precioTecleado = new WeakMap();
/* Cambios en el editor de un producto que se compra por cajas. Devuelve true si ya está hecho */
function inputCaja(p, c, t) {
  if (c === 'unidad') {
    const antes = !!p.caja;
    if (t.value === 'caja') {
      p.caja = p.caja || cajaDe(p.nombre) || { n: 0, ml: 0 };
      if (p.unidad === 'kg') p.unidad = 'ud';
    } else {
      delete p.caja;
      p.unidad = uni(t.value);
    }
    precioTecleado.delete(p);
    guardar('productos', p);
    if (antes || p.caja) listaProd();
    return true;
  }
  if (!p.caja || (c !== 'precio' && c !== 'cajaN' && c !== 'cajaMl')) return false;
  if (c === 'precio') precioTecleado.set(p, parse(t.value));
  const caja = precioTecleado.has(p) ? precioTecleado.get(p) : precioCaja(p);
  if (c === 'cajaN') p.caja.n = numCaja(parse(t.value));
  if (c === 'cajaMl') p.caja.ml = parse(t.value);
  if (porCaja(p) > 0 && caja > 0) {
    p.precio = r3(caja / porCaja(p));
    p.actualizado = new Date().toISOString();
  }
  const n = $('ep-caja');
  if (n) n.innerHTML = cajaProdHTML(p) || '<span class="hint">Escribe cuántas unidades trae la caja y su precio.</span>';
  if (c !== 'precio' && $('ep-e') && porCaja(p) > 0) $('ep-e').value = show(precioTecleado.has(p) ? caja : Math.round(precioCaja(p) * 100) / 100);
  guardar('productos', p);
  return true;
}
/* Alta de un producto: los campos de la caja solo se ven si se elige «€/caja» */
V.addEventListener('change', (e) => {
  if (e.target.id === 'np-unidad' && $('np-caja')) $('np-caja').hidden = e.target.value !== 'caja';
});
