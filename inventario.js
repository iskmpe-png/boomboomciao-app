/* ---- Inventario ----
   Cada zona (cocina, barra y sala) lleva su propio conteo y su propio historial. En «Todo» se ve
   el inventario general, que es la suma de las tres: ahí no se cuenta. */
const ZONAS_INV = ['cocina', 'barra', 'sala'];
/* Las elaboraciones de la casa (masas, salsas…) también se cuentan: valen lo que cuesta producirlas */
const elabInv = (b) => ({ id: b.id, nombre: b.nombre, proveedor: 'Elaboración de la casa', unidad: b.unidadBase, precio: costeUd(b), area: b.area, elab: true });
const elabsInv = () => ordenados(S.platos.filter((b) => b.base && b.nombre)).map(elabInv);
/* Todo lo que se puede contar: los productos de Precios y las elaboraciones */
const contables = () => S.productos.concat(elabsInv());
const contable = (id) => {
  const b = id ? idx().pl.get(id) : null;
  return prod(id) || (b && b.base ? elabInv(b) : null);
};
/* Lo que sale en el conteo de la zona elegida: lo suyo, y lo que ya estuviera contado en él
   aunque luego se haya cambiado de zona (así no desaparece una cantidad a medio contar) */
const deZona = (p, v) => areaDe(p) === area || !!(v && v.cantidades[p.id] > 0);
/* Para dictar: si un producto y una elaboración se llaman igual, gana el que se compra (tiene proveedor) */
function nombresInv() {
  const v = abierto(false),
    m = new Map();
  S.productos.filter((p) => deZona(p, v)).forEach((p) => m.set(norm(p.nombre), p));
  elabsInv()
    .filter((e) => deZona(e, v))
    .forEach((e) => {
      const k = norm(e.nombre),
        p = m.get(k);
      if (!p || !p.proveedor) m.set(k, e);
    });
  return m;
}
/* El bloque de elaboraciones empieza plegado y se queda como se deje; al buscar se abre solo */
let elabAbierto = false;
document.addEventListener(
  'toggle',
  (e) => {
    if (e.target.id === 'inv-elab' && !norm(fil.inv)) elabAbierto = e.target.open;
  },
  true,
);
function tituloElab(v) {
  const l = elabsInv().filter((e) => deZona(e, v)),
    n = v ? l.filter((e) => v.cantidades[e.id] > 0).length : 0;
  return 'Elaboraciones de la casa (' + l.length + ')' + (n ? ' · ' + n + (n === 1 ? ' contada' : ' contadas') : '');
}
const contadosPrimero = (l, v) => l.filter((p) => v.cantidades[p.id] > 0).concat(l.filter((p) => !(v.cantidades[p.id] > 0)));
function bloqueElab(v) {
  const f = norm(fil.inv);
  let l = elabsInv().filter((e) => deZona(e, v) && (!f || norm(e.nombre).indexOf(f) >= 0));
  if (!l.length) return '';
  if (!f && v) l = contadosPrimero(l, v);
  return (
    '<details id="inv-elab"' +
    (f || elabAbierto ? ' open' : '') +
    '><summary id="inv-elab-t">' +
    esc(tituloElab(v)) +
    '</summary><div class="rows">' +
    l.map((e) => filaInv(e, v)).join('') +
    '</div></details>'
  );
}
function filaInv(p, v) {
  const c = v ? Number(v.cantidades[p.id]) || 0 : 0;
  return (
    '<div class="row invrow" data-id="' +
    esc(p.id) +
    '"><div class="n"><b>' +
    esc(p.nombre) +
    '</b><span>' +
    esc(p.elab && !(p.precio > 0) ? 'Sin coste todavía' : (p.proveedor && !p.elab ? p.proveedor + ' · ' : '') + fEur.format(p.precio) + ' ' + UDP[p.unidad].slice(1)) +
    '</span></div>' +
    '<div class="q"><input class="num" data-c="cantidad" type="text" inputmode="decimal" aria-label="Cantidad de ' +
    esc(p.nombre) +
    '" placeholder="0" value="' +
    esc(show(c)) +
    '"><span>' +
    UDI[p.unidad] +
    '</span></div>' +
    '<div class="v" data-out="valor">' +
    (c ? fEur.format(c * p.precio) : '') +
    '</div></div>'
  );
}
function listaInv() {
  if (!$('lista-inv')) return;
  const v = abierto(false),
    f = norm(fil.inv),
    pk = idx().pk;
  let l = ordenados(S.productos).filter((p) => deZona(p, v) && (!f || pk.get(p.id).indexOf(f) >= 0));
  if (!f && v) l = contadosPrimero(l, v);
  const elab = bloqueElab(v);
  $('lista-inv').innerHTML =
    elab +
    (l.length
      ? l
          .slice(0, lim.inv)
          .map((p) => filaInv(p, v))
          .join('') + masHTML('inv', l.length)
      : elab
        ? ''
        : '<p class="hint" style="padding:10px 0">' +
          (f
            ? 'Ningún producto de ' + ZONATXT[area] + ' coincide.'
            : 'Aún no hay productos de ' + ZONATXT[area] + '. En Precios, con la zona «Todo» arriba, marca varios y pulsa «Acciones › Pasar a ' + ZONATXT[area] + '».') +
          '</p>');
}
/* Líneas de un conteo, con el precio de hoy */
const lineasDe = (v) =>
  contables()
    .filter((p) => v.cantidades[p.id] > 0)
    .map((p) =>
      Object.assign(
        { productoId: p.id, nombre: p.nombre, proveedor: p.proveedor, cantidad: Number(v.cantidades[p.id]), unidad: p.unidad, precio: p.precio },
        p.elab ? { elab: true } : null,
      ),
    );
const valorDe = (l) => suma(l, (x) => x.cantidad * x.precio);
function calcInv() {
  if (!$('inv-total')) return null;
  const v = abierto(false),
    l = v ? lineasDe(v) : [],
    total = valorDe(l),
    n = l.length;
  $('inv-total').textContent = fEur.format(total);
  $('inv-n').textContent = n === 1 ? '1 producto contado' : n + ' productos contados';
  if ($('inv-elab-t')) $('inv-elab-t').textContent = tituloElab(v);
  return { total: total, n: n };
}
const cerradosInv = () => S.inventarios.filter((x) => x.cerrado).sort((a, z) => z.fecha.localeCompare(a.fecha));
const cerradosZona = (z) => cerradosInv().filter((x) => x.area === z);
/* El historial que se ve: el de la zona, o todos en «Todo» */
const cerradosVista = () => (area ? cerradosZona(area) : cerradosInv());
/* Lo último que se sabe de una zona: su conteo en curso o, si no ha empezado ninguno, el último cerrado */
function figuraInv(z) {
  const v = abierto(false, z),
    l = v ? lineasDe(v) : [];
  if (l.length) return { zona: z, enCurso: true, fecha: v.fecha, lineas: l, total: valorDe(l) };
  const c = cerradosZona(z)[0];
  return c ? { zona: z, enCurso: false, fecha: c.fecha, lineas: c.lineas, total: c.total } : null;
}
/* Suma de un inventario cerrado de cada zona (el más reciente que cumpla la condición) */
function cierresJuntos(vale) {
  const l = ZONAS_INV.map((z) => cerradosZona(z).filter(vale || (() => true))[0]).filter(Boolean);
  if (!l.length) return null;
  return { fecha: l.map((c) => c.fecha).sort().pop(), total: suma(l, (c) => c.total), zonas: l.map((c) => c.area).join() };
}
function proximo() {
  const c = cerradosZona(area)[0];
  if (!c) return 'Aún no has cerrado ningún conteo de ' + ZONATXT[area] + '.';
  const d = new Date(c.fecha + 'T12:00:00'),
    per = S.ajustes.periodo;
  if (per === 'diario') d.setDate(d.getDate() + 1);
  else if (per === 'quincenal') d.setDate(d.getDate() + 15);
  else d.setMonth(d.getMonth() + 1);
  const f = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  return 'Último: ' + fFecha(c.fecha) + ' · próximo: ' + fFecha(f) + (f <= hoy() ? ' (toca ya)' : '');
}
function vInventario() {
  if (!S.productos.length) {
    $('vista').innerHTML = vacio(
      'Primero añade tus productos',
      'El inventario se cuenta sobre la lista de Precios.',
      '<a class="btn primary" href="#precios">Ir a Precios</a>',
    );
    return;
  }
  const v = abierto(false),
    cer = cerradosVista();
  const seg =
    '<div class="seg" role="group" aria-label="Vista del inventario"><button type="button" data-act="inv-sub" data-v="conteo" aria-pressed="' +
    (invSub === 'conteo') +
    '">' +
    (area ? 'Conteo' : 'General') +
    '</button><button type="button" data-act="inv-sub" data-v="hist" aria-pressed="' +
    (invSub === 'hist') +
    '">Historial</button></div>';
  if (invSub === 'hist' && invSel && cer.some((c) => c.id === invSel)) {
    vInvDetalle(cer.find((c) => c.id === invSel), seg);
    return;
  }
  if (invSub === 'hist') {
    $('vista').innerHTML =
      '<div class="bar">' +
      seg +
      '<span class="grow"></span>' +
      expHTML() +
      '</div><section class="card"><h3>' +
      (area ? 'Historial de ' + ZONATXT[area] : 'Historial de todas las zonas') +
      '</h3><div class="rows">' +
      (cer.length
        ? cer
            .map(
              (c) =>
                '<button class="row" type="button" data-act="inv-ver" data-id="' +
                esc(c.id) +
                '"><span class="n"><b>' +
                esc(fFecha(c.fecha) + (area ? '' : ' · ' + ZONATXT[c.area])) +
                '</b><span>' +
                esc(PER[c.periodo] + ' · ' + c.lineas.length + (c.lineas.length === 1 ? ' producto' : ' productos') + (nombre(c.por) ? ' · ' + nombre(c.por) : '')) +
                '</span></span><span class="d"><b>' +
                fEur.format(c.total) +
                '</b><span class="hint">Ver ›</span></span></button>',
            )
            .join('')
        : '<p class="hint">Aquí verás los conteos cerrados, con su fecha y el valor del stock.</p>') +
      '</div></section>';
    return;
  }
  if (!area) {
    vInvGeneral(seg);
    return;
  }
  $('vista').innerHTML =
    '<div class="bar">' +
    seg +
    '<div class="resumen"><b class="g" id="inv-total"></b><span id="inv-n"></span></div><button class="btn primary" type="button" data-act="cerrar-inv">Cerrar conteo</button>' +
    expHTML() +
    '</div>' +
    '<section class="card"><h3>Inventario de ' +
    ZONATXT[area] +
    '</h3><div class="ficha"><div class="field"><label for="inv-fecha">Fecha</label><input id="inv-fecha" type="date" value="' +
    esc(v ? v.fecha : hoy()) +
    '"></div>' +
    '<div class="field"><label for="inv-per">Frecuencia</label><select id="inv-per">' +
    Object.keys(PER)
      .map(
        (k) => '<option value="' + k + '"' + (k === S.ajustes.periodo ? ' selected' : '') + '>' + PER[k] + '</option>',
      )
      .join('') +
    '</select></div>' +
    '<div class="field wide"><label for="b-inv">Buscar producto</label><input id="b-inv" type="search" data-buscar="inv" autocomplete="off" value="' +
    esc(fil.inv) +
    '"></div></div>' +
    '<p class="hint" id="inv-cierre" aria-live="polite">' +
    esc(proximo()) +
    '</p>' +
    dictadoHTML('inv-dictado', 'sumar-inv', 'Cada dictado se suma a lo que ya llevas contado.') +
    panelInventarioPegado() +
    '<div class="rows" id="lista-inv"></div></section>';
  listaInv();
  calcInv();
}

/* El texto pegado se revisa antes de modificar el catálogo o el inventario. */
const aliasInventario = [
  [/^salsa (?:de )?(?:yogur|yogurt|yoghurt)$/, /^(?:satsiki|tzatziki)$/],
  [/^(?:paquetes? de )?focaccia$/, /^saltimboc(?:a|ca|as|cas)$/],
];

function leerInventarioPegado(texto, productos) {
  const medida = '([0-9]+(?:[.,][0-9]+)?)\\s*' + RU.replace('uds?', 'unds?|uds?') + '\\b';
  return texto.split(/\r?\n|;|,(?!\d)/).map(linea => linea.trim()).filter(Boolean).map(original => {
    const limpia = original.replace(/^\s*(?:[-*•]\s*|\d+[.)]\s+)/, '').replace(/\*/g, '').trim();
    const precio = /(?:^|\s)(\d+(?:[.,]\d+)?)\s*€\s*$/.exec(limpia);
    const linea = precio ? limpia.slice(0, precio.index).trim() : limpia;
    const total = new RegExp('\\(\\s*' + medida + '\\s*\\)', 'i').exec(linea);
    const sinTotal = total ? linea.replace(total[0], '').trim() : linea;
    const medidas = Array.from(sinTotal.matchAll(new RegExp(medida, 'gi')));
    const medidaUnica = medidas.length === 1 ? medidas[0] : null;
    const paquete = /^\d+(?:[.,]\d+)?\s*(?:paquetes?|cajas?|bolsas?)\s+de\s+/i;
    const simple = /^(\d+(?:[.,]\d+)?)\s+/.exec(sinTotal) || /\s+(\d+(?:[.,]\d+)?)$/.exec(sinTotal);
    const dato = total || medidaUnica || (!medidas.length && !paquete.test(sinTotal) ? simple : null);
    let nombre = total ? sinTotal.replace(paquete, '') : dato ? sinTotal.replace(dato[0], ' ') : sinTotal.replace(paquete, '');
    nombre = nombre.replace(/^\s*de\s+|^\s*[:=-]+|[:=-]+\s*$/gi, '').trim();
    const clave = norm(nombre);
    const exactos = productos.filter(p => norm(p.nombre) === clave);
    const alias = aliasInventario.find(([origen]) => origen.test(clave));
    const candidatos = exactos.length || !alias ? exactos : productos.filter(p => alias[1].test(norm(p.nombre)));
    const unidad = dato?.[2] ? claseU(dato[2].toLowerCase()) : '';
    return { original, nombre, precio: precio?.[1] || '', cantidad: dato?.[1] || '', unidad, producto: candidatos.length === 1 ? candidatos[0] : null };
  });
}

function panelInventarioPegado() {
  return '<details><summary>Pegar inventario</summary><div class="col">' +
    '<label for="inv-pegado">Texto del inventario</label><textarea id="inv-pegado" rows="4" placeholder="Una línea por producto"></textarea>' +
    '<div><button class="btn small" type="button" data-act="revisar-inv-pegado">Revisar líneas</button></div>' +
    '<div id="inv-pegado-msg" aria-live="polite"></div><div id="inv-pegado-revision"></div></div></details>';
}

function revisarInventarioPegado() {
  const inventario = abierto(false);
  const productos = ordenados(contables().filter(p => deZona(p, inventario)));
  const filas = leerInventarioPegado($('inv-pegado').value, productos);
  $('inv-pegado-msg').textContent = filas.length ? 'Revise las sugerencias y complete las líneas pendientes.' : 'Pegue el texto primero.';
  const opcionesUnidad = [['', 'Unidad del catálogo'], ['ud', 'ud'], ['kg', 'kg'], ['g', 'g'], ['l', 'l'], ['ml', 'ml']];
  const html = filas.map(fila => {
    const opciones = productos.map(p => '<option value="' + esc(p.id) + '"' +
      (p.id === fila.producto?.id ? ' selected' : '') + '>' + esc(p.nombre + ' · ' + (p.proveedor || UDI[p.unidad])) + '</option>').join('');
    return '<fieldset class="card col" data-inv-pegado-fila><legend>' + esc(fila.original) + '</legend>' +
      '<label>Producto <select data-campo="producto"><option value="">Seleccione un producto</option>' +
      opciones + (puede(2) ? '<option value="nuevo">Crear producto en Precios</option>' : '') +
      '<option value="omitir">Omitir esta línea</option></select></label>' +
      '<label>Cantidad <input data-campo="cantidad" inputmode="decimal" value="' + esc(fila.cantidad) + '"></label>' +
      '<label>Unidad <select data-campo="unidad">' + opcionesUnidad.map(([id, texto]) =>
        '<option value="' + id + '"' + (fila.unidad === id ? ' selected' : '') + '>' + texto + '</option>').join('') +
      '</select></label>' + (puede(2) ? '<details><summary>Datos para crear un producto</summary>' +
        '<label>Nombre <input data-campo="nombre" value="' + esc(fila.nombre) + '"></label>' +
        '<label>Precio por kg, litro o unidad (€) <input data-campo="precio" inputmode="decimal" value="' + esc(fila.precio) + '"></label></details>' : '') + '</fieldset>';
  }).join('');
  $('inv-pegado-revision').dataset.texto = $('inv-pegado').value;
  $('inv-pegado-revision').innerHTML = filas.length ? html +
    '<button class="btn primary" type="button" data-act="confirmar-inv-pegado">Sumar líneas revisadas</button>' : '';
}

function confirmarInventarioPegado() {
  if (!area) return;
  const panel = $('inv-pegado-revision');
  const aviso = $('inv-pegado-msg');
  if (panel.dataset.texto !== $('inv-pegado').value) { aviso.textContent = 'El texto cambió. Vuelva a revisar las líneas.'; return; }
  const filas = Array.from(panel.querySelectorAll('[data-inv-pegado-fila]'));
  const pendientes = [];
  const nombresNuevos = new Set();
  for (const [indice, fila] of filas.entries()) {
    const leer = campo => fila.querySelector('[data-campo="' + campo + '"]')?.value.trim() || '';
    const error = texto => { aviso.textContent = 'Línea ' + (indice + 1) + '. ' + texto; };
    const id = leer('producto');
    if (id === 'omitir') continue;
    const cantidad = Number(leer('cantidad').replace(',', '.'));
    if (!Number.isFinite(cantidad) || cantidad <= 0) return error('Indique una cantidad mayor que cero.');
    const unidad = leer('unidad');
    const base = unidad === 'g' ? 'kg' : unidad === 'ml' ? 'l' : unidad;
    const cantidadBase = unidad === 'g' || unidad === 'ml' ? cantidad / 1000 : cantidad;
    if (r3(cantidadBase) <= 0) return error('La cantidad es demasiado pequeña para este inventario.');
    if (id === 'nuevo' && puede(2)) {
      const nombre = leer('nombre');
      const precioTexto = leer('precio');
      const precio = Number(precioTexto.replace(',', '.'));
      const clave = norm(nombre);
      if (!clave || !base || !precioTexto || !Number.isFinite(precio) || precio < 0) return error('Complete nombre, unidad y precio del producto nuevo.');
      if (contables().some(p => norm(p.nombre) === clave) || nombresNuevos.has(clave)) return error('Ese producto ya existe o aparece dos veces como nuevo.');
      nombresNuevos.add(clave);
      pendientes.push({ nombre, precio, base, cantidadBase });
    } else {
      const p = contable(id);
      if (!p || !deZona(p, abierto(false))) return error('Seleccione un producto del catálogo o marque la línea para omitir.');
      if (base && p.unidad !== base) return error('La unidad indicada no coincide con la del catálogo.');
      pendientes.push({ p, cantidadBase });
    }
  }
  if (!pendientes.length) { aviso.textContent = 'No hay líneas para sumar.'; return; }
  const inventario = abierto(true);
  for (const linea of pendientes) {
    const p = linea.p || crearProd(linea.nombre, '', linea.precio, linea.base, area);
    inventario.cantidades[p.id] = r3((Number(inventario.cantidades[p.id]) || 0) + linea.cantidadBase);
  }
  guardar('inventarios', inventario, true);
  panel.innerHTML = '';
  $('inv-pegado').value = '';
  aviso.textContent = pendientes.length + ' líneas sumadas.';
  listaInv();
  calcInv();
}

/* Fila editable de un inventario cerrado: cantidad, unidad y precio se pueden corregir */
function filaEdit(x, i) {
  const u = uni(x.unidad);
  return (
    '<tr data-il="' + i + '"><td>' + esc(x.nombre) + '</td><td><div class="q"><input class="num" data-il="cantidad" type="text" inputmode="decimal" aria-label="Cantidad de ' + esc(x.nombre) + '" value="' + esc(show(x.cantidad)) + '"> ' +
    '<select data-il="unidad" aria-label="Unidad de ' + esc(x.nombre) + '">' + ['kg', 'l', 'ud'].map((k) => '<option value="' + k + '"' + (k === u ? ' selected' : '') + '>' + UDI[k] + '</option>').join('') + '</select></div></td>' +
    '<td><input class="num" data-il="precio" type="text" inputmode="decimal" aria-label="Precio de ' + esc(x.nombre) + '" value="' + esc(show(x.precio)) + '"></td><td data-out="vl">' + fEur.format(x.cantidad * x.precio) + '</td></tr>'
  );
}
/* Una tabla por proveedor */
function tablasInv(lineas, edit) {
  const g = {};
  lineas.forEach((l) => (g[l.proveedor || 'Sin proveedor'] = g[l.proveedor || 'Sin proveedor'] || []).push(l));
  return Object.keys(g)
    .sort((a, z) => a.localeCompare(z, 'es'))
    .map((k) => {
      const l = g[k].slice().sort((a, z) => a.nombre.localeCompare(z.nombre, 'es'));
      return (
        '<section class="card"><h3>' + esc(k) + ' <small class="hint">' + fEur.format(valorDe(l)) + '</small></h3><div class="tabla"><table class="nivel"><thead><tr><th>Producto</th><th>Cantidad</th><th>Precio</th><th>Valor</th></tr></thead><tbody>' +
        l.map((x) => (edit ? filaEdit(x, lineas.indexOf(x)) : '<tr><td>' + esc(x.nombre) + '</td><td>' + fNum(x.cantidad, 3) + ' ' + UDI[uni(x.unidad)] + '</td><td>' + fEur.format(x.precio) + '</td><td>' + fEur.format(x.cantidad * x.precio) + '</td></tr>')).join('') +
        '</tbody></table></div></section>'
      );
    })
    .join('');
}
/* «Todo»: el inventario general */
function vInvGeneral(seg) {
  const l = ZONAS_INV.map((z) => ({ z: z, f: figuraInv(z) })),
    con = l.filter((x) => x.f);
  const estado = (f) =>
    !f
      ? 'Sin contar todavía'
      : (f.enCurso ? 'Conteo en curso del ' : 'Último cierre: ') + fFecha(f.fecha) + ' · ' + f.lineas.length + (f.lineas.length === 1 ? ' producto' : ' productos');
  $('vista').innerHTML =
    '<div class="bar">' + seg + '<div class="resumen"><b class="g">' + fEur.format(suma(con, (x) => x.f.total)) + '</b><span>inventario general</span></div>' + expHTML() + '</div>' +
    '<section class="card"><h3>Inventario general</h3><p class="hint">La suma de lo último de cada zona. Para contar, entra en la zona.</p><div class="rows">' +
    l
      .map(
        (x) =>
          '<button class="row" type="button" data-act="inv-zona" data-v="' + x.z + '"><span class="n"><b>' + ZONATXT[x.z] + '</b><span>' + esc(estado(x.f)) +
          '</span></span><span class="d"><b>' + (x.f ? fEur.format(x.f.total) : '—') + '</b><span class="hint">Contar ›</span></span></button>',
      )
      .join('') +
    '</div></section>' +
    con.map((x) => '<h2 class="inv-zona-t">' + ZONATXT[x.z] + '</h2>' + tablasInv(x.f.lineas)).join('');
}
/* Un inventario guardado, producto a producto y agrupado por proveedor */
function vInvDetalle(c, seg) {
  const z = cerradosZona(c.area),
    ant = z[z.findIndex((x) => x.id === c.id) + 1];
  $('vista').innerHTML =
    '<div class="bar">' + seg + '<button class="btn" type="button" data-act="inv-ver" data-id="">← Historial</button><span class="grow"></span>' + expHTML() + '</div>' +
    '<section class="card"><h2>Inventario de ' + ZONATXT[c.area] + ' del ' + esc(fFecha(c.fecha)) + '</h2><p class="hint">' + esc(PER[c.periodo]) + ' · ' + c.lineas.length + ' productos' + (nombre(c.por) ? ' · cerró ' + esc(nombre(c.por)) : '') + '</p>' +
    '<div class="kpis"><div class="kpi"><span class="lbl">Valor del stock</span><b id="inv-d-total">' + fEur.format(c.total) + '</b></div>' +
    (ant ? '<div class="kpi"><span class="lbl">Frente al ' + esc(fFecha(ant.fecha)) + '</span><b>' + (c.total >= ant.total ? '+' : '') + fEur.format(c.total - ant.total) + '</b></div>' : '') + '</div></section>' +
    (puede(2) ? '<section class="card"><p class="hint">Puede corregir cantidad, unidad y precio de cada línea; el valor se recalcula solo.</p></section>' : '') +
    tablasInv(c.lineas, puede(2)) +
    (puede(2) ? sumarHTML(c) : '') +
    (puede(2) ? '<div class="acciones"><button class="btn small peligro" type="button" data-act="borrar-inv" data-id="' + esc(c.id) + '">Eliminar este inventario</button></div>' : '');
}
/* Sumar a un inventario cerrado las líneas de otro de la misma zona (el otro desaparece del historial) */
function sumarHTML(c) {
  const o = cerradosZona(c.area).filter((x) => x.id !== c.id);
  if (!o.length) return '';
  return (
    '<section class="card"><h3>Sumar otro inventario</h3><p class="hint">Junta las líneas de otro conteo de ' + ZONATXT[c.area] + ' en este (mismo producto y unidad se suman) y el otro se quita del historial.</p>' +
    '<div class="field"><label for="inv-otro">Inventario a sumar</label><select id="inv-otro">' + o.map((x) => '<option value="' + esc(x.id) + '">' + esc(fFecha(x.fecha) + ' · ' + x.lineas.length + ' prod. · ' + fEur.format(x.total)) + '</option>').join('') + '</select></div>' +
    '<div class="acciones"><button class="btn" type="button" data-act="inv-sumar" data-id="' + esc(c.id) + '">Sumar a este inventario</button></div></section>'
  );
}
function sumarInv(id, otroId) {
  const c = S.inventarios.find((x) => x.id === id),
    o = S.inventarios.find((x) => x.id === otroId);
  if (!c || !o || c === o || !c.cerrado || !o.cerrado || c.area !== o.area) return false;
  o.lineas.forEach((l) => {
    const m = c.lineas.find((x) => x.productoId === l.productoId && uni(x.unidad) === uni(l.unidad));
    if (m) m.cantidad = r3(m.cantidad + l.cantidad);
    else c.lineas.push(Object.assign({}, l));
  });
  c.total = Math.round(valorDe(c.lineas) * 100) / 100;
  guardar('inventarios', c, true);
  borrar('inventarios', o.id);
  return true;
}
function inputLineaInv(t) {
  const f = t.closest('tr[data-il]'),
    c = S.inventarios.find((x) => x.id === invSel);
  if (!f || !c || !c.cerrado || !puede(2)) return;
  const l = c.lineas[Number(f.dataset.il)];
  if (!l) return;
  if (t.dataset.il === 'cantidad') l.cantidad = Math.max(0, parse(t.value) || 0);
  else if (t.dataset.il === 'precio') l.precio = Math.max(0, parse(t.value) || 0);
  else if (t.dataset.il === 'unidad') l.unidad = uni(t.value);
  q(f, '[data-out="vl"]').textContent = fEur.format(l.cantidad * l.precio);
  c.total = Math.round(valorDe(c.lineas) * 100) / 100;
  if ($('inv-d-total')) $('inv-d-total').textContent = fEur.format(c.total);
  guardar('inventarios', c);
}
function inputInventario(e) {
  if (e.target.dataset.il) return inputLineaInv(e.target);
  const t = e.target,
    f = t.closest('.invrow');
  if (!f || t.dataset.c !== 'cantidad') return;
  const p = contable(f.dataset.id);
  if (!p) return;
  const v = abierto(true),
    c = parse(t.value);
  if (!v) return;
  if (c > 0) v.cantidades[p.id] = c;
  else delete v.cantidades[p.id];
  q(f, '[data-out="valor"]').textContent = c ? fEur.format(c * p.precio) : '';
  calcInv();
  guardar('inventarios', v);
}
function cerrarInv() {
  const v = abierto(false),
    r = calcInv();
  if (!v || !r || !r.n) {
    $('inv-cierre').textContent = 'Cuenta al menos un producto antes de cerrar.';
    return;
  }
  v.lineas = lineasDe(v);
  v.total = Math.round(r.total * 100) / 100;
  v.periodo = S.ajustes.periodo;
  v.cerrado = true;
  v.por = miId || '';
  guardar('inventarios', v, true);
  invSub = 'hist';
  vInventario();
  toast('Conteo de ' + ZONATXT[v.area] + ' guardado en el historial');
}
