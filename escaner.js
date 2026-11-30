/* ---- Escáner de albaranes ---- */
let escaneo = null;

/* ---- Lo aprendido de los albaranes ya guardados ----
   Por proveedor y texto de la línea: con qué producto se enlazó, con qué nombre y unidad se apuntó
   y qué propuestas se rechazaron. No hace falta guardar nada aparte: sale de las compras. */
const claveLinea = (prov, desc) => norm(prov) + '|' + norm(desc);
function memoriaAlbaranes() {
  const m = new Map();
  S.compras
    .slice()
    .sort((a, z) => String(a.creado || a.fecha).localeCompare(String(z.creado || z.fecha)))
    .forEach((c) => {
      const contados = {};
      c.lineas.forEach((l) => {
        if (!l.desc) return;
        const k = claveLinea(c.proveedor, l.desc),
          x = m.get(k) || { no: {} };
        x.ultima = l;
        /* Cada albarán cuenta una sola vez por línea y propuesta */
        (l.no || []).forEach((t) => {
          if (contados[k + t]) return;
          contados[k + t] = true;
          x.no[t] = (x.no[t] || 0) + 1;
        });
        m.set(k, x);
      });
    });
  return m;
}
/* A la segunda vez que se dice que no a algo, no se vuelve a proponer */
const NO_MAX = 2;
const callada = (l, tipo) => !!(l.vetos && l.vetos[tipo] >= NO_MAX);
/* Un producto del mismo proveedor cuyo nombre está (casi entero) en lo escrito */
const palabras = (t) => norm(t).replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
function parecidoProv(nombre, proveedor) {
  const pv = norm(proveedor),
    n = ' ' + palabras(nombre).join(' ') + ' ';
  if (!pv) return null;
  let mejor = null,
    pm = 0;
  S.productos.forEach((p) => {
    if (norm(p.proveedor) !== pv) return;
    const t = palabras(p.nombre).filter((x) => x.length > 2);
    if (!t.length) return;
    const parte = t.filter((x) => n.indexOf(' ' + x + ' ') >= 0).length / t.length,
      s = parte + t.length / 100;
    if (parte >= 0.75 && s > pm) {
      pm = s;
      mejor = p;
    }
  });
  return mejor;
}

/* ---- Lectura con IA: se enseña la del modelo rápido en cuanto llega. El preciso solo entra solo si el
   rápido no responde a tiempo o no saca nada; si las cuentas no cuadran, se avisa y se puede pedir ---- */
const sumaLeida = (d) => suma(d.lineas || [], (l) => Number(l.importe) || (Number(l.cantidad) || 0) * (Number(l.precio) || 0));
/* Cuánto se aleja una lectura de lo que dice el documento (0 = cuadra) */
function desvio(d) {
  if (!d || !Array.isArray(d.lineas) || !d.lineas.length) return 9;
  const base = Number(d.base_imponible) || 0;
  if (base > 0) return Math.abs(sumaLeida(d) - base) / base;
  return d.lineas.some((l) => !(Number(l.cantidad) > 0) || !(Number(l.precio) > 0 || Number(l.importe) > 0)) ? 1 : 0;
}
/* Hasta 4 páginas por consulta; si hay más, se leen por tandas (de dos en dos) y se juntan las líneas */
async function leerTandas(pr, imgs, nivel, signal) {
  const tandas = [];
  for (let k = 0; k < Math.max(1, imgs.length); k += 4) tandas.push(imgs.slice(k, k + 4));
  const rs = await enParalelo(
    tandas,
    (t, k) => sAPI.json(pr + (tandas.length > 1 ? '\nEstas son las páginas ' + (k * 4 + 1) + ' a ' + (k * 4 + t.length) + ' de ' + imgs.length + '.' : ''), { images: t, cache: false, nivel: nivel, signal: signal }),
    2,
  );
  const d = Object.assign({}, rs[0] || {});
  rs.slice(1).forEach((r) => {
    if (!r) return;
    d.lineas = (Array.isArray(d.lineas) ? d.lineas : []).concat(Array.isArray(r.lineas) ? r.lineas : []);
    if (!d.total && r.total) d.total = r.total;
    if (!d.base_imponible && r.base_imponible) d.base_imponible = r.base_imponible;
  });
  return d;
}
/* Lo que se espera a la lectura rápida antes de pasar a la otra */
const topeRapida = (paginas) => 40000 + Math.max(0, paginas - 1) * 10000;
/* vivo(): si aún se quiere el resultado (la pantalla de espera, o seguir en la cola) */
async function leerAlbaran(pr, imgs, mio, vivo = () => escaneo === mio) {
  const corte = (mio.corte = new AbortController()),
    reloj = setTimeout(() => corte.abort(), topeRapida(imgs.length));
  try {
    const d = await leerTandas(pr, imgs, 'simple', corte.signal);
    if (desvio(d) < 9) return d;
  } catch (e) {
    if (!vivo()) throw e;
  } finally {
    clearTimeout(reloj);
  }
  mio.repaso = true;
  if (pant === 'compras' && escaneo === mio) vCompras();
  if (!vivo()) throw new Error('cancelado');
  mio.corte = new AbortController();
  return leerTandas(pr, imgs, 'alto', mio.corte.signal);
}
/* Pantalla de espera: cuenta los segundos mientras se lee */
function esperaLectura(n, extra) {
  const mio = (escaneo = Object.assign({ estado: 'leyendo', n: n, desde: Date.now() }, extra));
  const reloj = setInterval(() => {
    if (escaneo !== mio) return clearInterval(reloj);
    const el = $('sc-seg');
    if (el) el.textContent = Math.round((Date.now() - mio.desde) / 1000) + ' s';
  }, 1000);
  vCompras();
  return mio;
}
/* Lo leído → la pantalla de revisión */
function montarRevision(d, archivos, fuente, zona) {
  const prov = String((d && d.proveedor) || '').trim(),
    pvx = proveedores().filter((x) => norm(x) === norm(prov))[0] || prov,
    memo = memoriaAlbaranes();
  const lineas = (Array.isArray(d && d.lineas) ? d.lineas : []).map((l) => lineaEscaneada(l, pvx, memo, zona));
  lineas.forEach((l) => proponer(l, pvx));
  const fe = /^\d{4}-\d{2}-\d{2}$/.test((d && d.fecha) || '') ? d.fecha : hoy();
  return {
    estado: 'revisar',
    proveedor: pvx,
    fecha: fe,
    albaran: String((d && d.albaran) || ''),
    importe: r3(Number(d && d.base_imponible) || suma(lineas, (l) => l.importe) || 0),
    total: Number(d && d.total) || 0,
    lineas: lineas,
    /* Los archivos leídos se guardan como prueba de la compra */
    archivos: archivos,
    recibe: miNombre(),
    /* La zona elegida al subirlo (los de la cola) */
    area: zona || '',
    /* Para avisar si las cuentas no cuadran y poder volver a leerlo */
    fuente: fuente,
    cuadra: desvio(d) <= 0.03,
    suma: d && Array.isArray(d.lineas) ? sumaLeida(d) : 0,
    base: Number(d && d.base_imponible) || 0,
  };
}
/* Volver a leerlo con el modelo preciso, a petición */
async function releerAlbaran() {
  const antes = escaneo;
  if (!antes || !antes.fuente) return;
  const mio = esperaLectura(antes.archivos.length, { repaso: true, volver: antes, corte: new AbortController() });
  try {
    const d = await leerTandas(antes.fuente.pr, antes.fuente.imgs, 'alto', mio.corte.signal);
    if (escaneo !== mio) return;
    const n = montarRevision(d, antes.archivos, antes.fuente);
    n.recibe = antes.recibe;
    n.area = antes.area;
    n.cola = antes.cola;
    escaneo = n;
  } catch (e) {
    if (escaneo !== mio) return;
    escaneo = antes;
    toast(errIA(e));
  }
  if (pant === 'compras') vCompras();
}
/* Los archivos de UN albarán → las fotos y el encargo que se mandan a leer */
async function prepararLectura(archivos) {
  const textos = [],
    imgs = [];
  /* Fotos a 1800 puntos: de sobra para leerlas y suben antes */
  (await enParalelo(archivos, (f) => leerDocumento(f, 1800), 3)).forEach((d) => {
    textos.push(...d.textos);
    imgs.push(...d.imagenes);
  });
  const pr =
    'Esto es UN albarán o factura de proveedor de un restaurante en España' + (imgs.length > 1 ? ', en varias páginas' : '') + '. Extrae los datos y responde SOLO con JSON con esta forma exacta:\n' +
    '{"proveedor":"nombre comercial del proveedor","fecha":"AAAA-MM-DD","albaran":"número de albarán o factura","base_imponible":número sin IVA o null,"total":número con IVA o null,"lineas":[{"descripcion":"nombre del producto tal como está escrito","cantidad":número,"unidad":"kg"|"l"|"ud"|"caja","unidades_por_caja":número o null,"contenido":número o null,"contenido_unidad":"g"|"kg"|"ml"|"cl"|"l"|null,"precio":número,"importe":número}]}\n' +
    'Cómo rellenar cada línea, copiando lo que pone el documento SIN hacer tú las cuentas:\n' +
    '- descripcion: copia el texto del producto letra por letra (mismas palabras, abreviaturas, marcas y medidas). No lo traduzcas, resumas ni corrijas.\n' +
    '- cantidad y unidad: lo que factura el documento, con su unidad. KG → "kg"; L o LTR → "l"; cajas o packs → "caja" y cantidad = cuántas cajas; UD, UN, botes, botellas, latas, bolsas, bandejas o paquetes sueltos → "ud" y cantidad = cuántos.\n' +
    '- unidades_por_caja: SOLO cuando unidad es "caja": cuántas unidades trae cada caja (en "24x33cl" son 24). Si no lo dice, null.\n' +
    '- contenido y contenido_unidad: SOLO con "ud" o "caja": cuánto pesa o trae CADA unidad suelta ("Nata 1L" → 1 y "l"; "Rúcula bandeja 125 g" → 125 y "g"; en "24x33cl" → 33 y "cl"). Si no lo dice en ningún sitio, null. No lo inventes.\n' +
    '- precio: precio de UNA unidad facturada (de una caja si unidad es "caja"), sin IVA y con el descuento de la línea ya aplicado.\n' +
    '- importe: importe de la línea sin IVA.\n' +
    'Números con punto decimal. Si un dato no se lee, null. No inventes líneas. No incluyas como línea los totales, el IVA, los portes ni los descuentos generales.\n' +
    'Proveedores conocidos: ' +
    proveedores().join(', ') +
    (textos.length ? '\n\nTEXTO DEL DOCUMENTO (las columnas van separadas por ;):\n' + textos.join('\n').slice(0, 30000) : '');
  return { pr: pr, imgs: imgs };
}
async function escanear() {
  if (!sAPI) {
    toast('La lectura de albaranes necesita la IA activada.');
    return;
  }
  /* Fotos o PDF (escaneado o digital). Varias fotos = varias páginas del mismo albarán. */
  const fs = await elegirArchivos('image/*,.pdf', true);
  if (!fs.length) return;
  const mio = esperaLectura(fs.length);
  try {
    const f = await prepararLectura(fs);
    if (escaneo !== mio) return;
    const d = await leerAlbaran(f.pr, f.imgs, mio);
    if (escaneo !== mio) return;
    escaneo = montarRevision(d, fs, f);
  } catch (e) {
    /* Cancelado mientras se leía: no se pisa nada */
    if (escaneo !== mio) return;
    escaneo = { estado: 'error', msg: errIA(e) };
  }
  if (pant === 'compras') vCompras();
}
/* Una línea leída por la IA → línea de la app. El nombre y la unidad son los del albarán, salvo que
   ya esté enlazada a un producto en kg o L, o que otra vez se corrigiera a mano */
function lineaEscaneada(l, pvx, memo, zona) {
  const u = ['kg', 'l', 'ud'].indexOf(l.unidad) >= 0 ? l.unidad : 'ud',
    c = Number(l.cantidad) || 0,
    im = Number(l.importe) || 0;
  let pr = Number(l.precio) || 0;
  if (!pr && im && c) pr = im / c;
  /* Si precio × cantidad no cuadra con el importe, manda el importe (la IA a veces lee mal una columna) */
  if (im > 0 && c > 0 && pr > 0 && Math.abs(pr * c - im) / im > 0.15) pr = im / c;
  const desc = String(l.descripcion || '').trim(),
    m = memo ? memo.get(claveLinea(pvx, desc)) : null,
    antes = m && m.ultima,
    vetos = m ? m.no : {};
  let p = (antes && prod(antes.productoId)) || prodPorNombre(desc),
    porParecido = false;
  if (!p && !(antes && !antes.productoId && vetos.parecido) && !(vetos.parecido >= NO_MAX)) {
    p = parecidoProv(desc, pvx);
    porParecido = !!p;
  }
  /* ¿Va por cajas? Solo en barra: lo que se hizo la otra vez; si no, lo que dice el albarán */
  const enCaja = l.unidad === 'caja',
    texto = cajaDe(desc),
    nCaja = numCaja(l.unidades_por_caja) || (texto && texto.n) || 0,
    cu = FMT_U[String(l.contenido_unidad || '').toLowerCase().trim()],
    mlIA = enCaja && cu && cu[0] === 'l' ? (Number(l.contenido) || 0) * cu[1] : 0;
  let caja = null;
  if (antes && antes.caja) caja = { cajas: c, n: antes.caja.n, ml: antes.caja.ml, precio: r3(pr) };
  else if (!(antes && antes.sinCaja) && (zona || zonaCompra(pvx)) === 'barra' && (enCaja || (texto && pr >= 4)))
    caja = { cajas: c, n: nCaja || (p && p.caja && p.caja.n) || 0, ml: mlIA || (texto && texto.ml) || (p && p.caja && p.caja.ml) || 0, precio: r3(pr) };
  /* Una caja fuera de barra es una unidad con todo su contenido */
  const total = enCaja && nCaja && Number(l.contenido) > 0 ? Number(l.contenido) * nCaja : l.contenido;
  const orig = { cantidad: c, unidad: u, precio: r3(pr) },
    alt = caja ? null : aKgL({ cantidad: c, unidad: u, precio: pr, importe: im, contenido: total, contenido_unidad: l.contenido_unidad, desc: desc + ' ' + (p ? p.nombre : '') }),
    x = Object.assign(
      { desc: desc, nombre: p ? p.nombre : (antes && !antes.productoId && antes.nombre) || desc, pid: p ? p.id : '', importe: im, orig: orig, alt: alt, vetos: vetos, porParecido: porParecido },
      orig,
    );
  if (caja) {
    x.caja = caja;
    aplicarCaja(x);
    return x;
  }
  if (antes && antes.sinCaja) x.sinCaja = true;
  if (alt && (antes ? !!antes.conv : !!(p && p.unidad === alt.unidad))) Object.assign(x, alt);
  /* La unidad que se corrigió a mano la otra vez */
  else if (antes && !antes.conv && !antes.caja && antes.unidad !== u) x.unidad = antes.unidad;
  return x;
}
/* El producto al que afectaría guardar la línea: el enlazado, o el que se va a renombrar */
const prodDeLinea = (l) => prod(l.pid) || (l.antes && l.modo === 'renombrar' ? prod(l.antes) : null);
/* Un precio que se multiplica o divide por más de tres suele ser una unidad mal puesta (una caja
   apuntada como unidad): no se marca solo */
const saltoRaro = (l, p) => !!(p && p.precio > 0.01 && (l.precio > p.precio * 3 || l.precio < p.precio / 3));
/* Qué se propone hacer en Precios con una línea (lo marcado por defecto) */
function proponer(l, prov, aMano) {
  aplicarCaja(l);
  const p = prodDeLinea(l),
    no = l.dijoNo || (l.dijoNo = {});
  l.pasar = !!(p && puedeArea(p) && p.unidad === 'ud' && l.conv && l.unidad !== 'ud' && !no.pasar && !callada(l, 'pasar'));
  l.act = !!(
    p &&
    puedeArea(p) &&
    (p.unidad === l.unidad || l.pasar) &&
    l.precio > 0 &&
    Math.abs(p.precio - l.precio) >= 0.005 &&
    !no.act &&
    !callada(l, 'act') &&
    !saltoRaro(l, p) &&
    (aMano || !p.proveedor || !prov || norm(p.proveedor) === norm(prov))
  );
  l.nuevo = !prod(l.pid) && (!l.antes || l.modo === 'nuevo') && !!l.nombre.trim() && (l.forzado || (!no.nuevo && !callada(l, 'nuevo')));
  /* Lo que se ha llegado a proponer: si luego no se acepta, cuenta como un «no» */
  const o = l.ofrecido || (l.ofrecido = {});
  ['act', 'pasar', 'nuevo'].forEach((k) => l[k] && (o[k] = true));
}
const PEND_TXT = 'queda pendiente de aprobar por el encargado';
/* La zona propuesta para una compra nueva: la de la persona, si es de una sola; si no, Barra o Sala
   cuando están elegidas arriba; si no, la de los productos que ya hay de ese proveedor */
function zonaCompra(proveedor) {
  if (miArea() !== 'todas') return miArea();
  if (area === 'barra' || area === 'sala') return area;
  return zonaProveedor(proveedor) || 'cocina';
}
/* La del albarán que se está revisando: la elegida en su formulario o la propuesta */
const zonaEscaneo = () => escaneo.area || zonaCompra(escaneo.proveedor);
/* Enlaza una línea con un producto elegido a mano (o la suelta, con p vacío). Al soltarla cambiando
   el nombre se recuerda cuál era, para ofrecer renombrarlo */
function enlazarLinea(l, p) {
  if (!p && l.pid) l.antes = l.pid;
  if (p) l.antes = '';
  if ((p ? p.id : '') !== l.pid) l.ofrecido = {};
  l.pid = p ? p.id : '';
  l.porParecido = false;
  const ant = l.antes ? prod(l.antes) : null;
  l.modo = !ant ? '' : l.modo === 'nuevo' || !puedeArea(ant) || callada(l, 'renombrar') ? 'nuevo' : 'renombrar';
  proponer(l, escaneo ? escaneo.proveedor : '', true);
}
const scBoton = (act, texto, extra) => '<button class="link" type="button" data-act="' + act + '"' + (extra || '') + '>' + texto + '</button>';
const scMarca = (campo, marcada, texto) => '<label class="check"><input type="checkbox" data-sc="' + campo + '"' + (marcada ? ' checked' : '') + '> ' + texto + '</label>';
/* La unidad: como viene en el albarán o pasada a kg/L */
function unidadHTML(l) {
  if (l.caja) return cajaNotaHTML(l.caja);
  const o = l.orig;
  if (l.conv)
    return (
      '<span class="hint sc-conv">' + esc(convTxt(l.conv, l.cantidad, l.precio)) + '</span>' +
      (o ? scBoton('sc-conv', 'Dejarlo como en el albarán (' + fNum(o.cantidad, 3) + ' ' + UDI[o.unidad] + ' a ' + fEur.format(o.precio) + ')') : '')
    );
  if (l.alt && !callada(l, 'conv'))
    return scBoton('sc-conv', 'Pasar a ' + UDP[l.alt.unidad] + ' (' + fNum(l.alt.cantidad, 3) + ' ' + UDI[l.alt.unidad] + ' a ' + fEur.format(l.alt.precio) + ')');
  return '';
}
function notaLinea(l) {
  return unidadHTML(l) + notaLinea0(l);
}
function precioHTML(l, p) {
  const otro = p.proveedor && escaneo.proveedor && norm(p.proveedor) !== norm(escaneo.proveedor),
    dif = l.precio > 0 && Math.abs(p.precio - l.precio) >= 0.005;
  if (p.unidad === 'ud' && l.conv && l.unidad !== 'ud' && puedeArea(p))
    return callada(l, 'pasar')
      ? ''
      : scMarca('pasar', l.pasar, 'Pasar «' + esc(p.nombre) + '» a ' + UDP[l.unidad] + ' (1 ud = ' + medTxt(l.conv.c, l.conv.u) + ') y poner ' + fEur.format(l.precio) + '. Las fichas que lo usan se ajustan solas.');
  if (p.unidad !== l.unidad)
    return callada(l, 'pasar') ? '' : '<span class="hint">En Precios va en ' + UDP[p.unidad] + (puedeArea(p) ? ': revisa la unidad antes de actualizar.' : ': el cambio de formato ' + PEND_TXT + '.') + '</span>';
  if (!dif) return '<span class="hint">Mismo precio que en Precios.</span>';
  if (callada(l, 'act')) return '';
  return (
    (saltoRaro(l, p) ? '<span class="hint" style="color:var(--warn)">El precio cambia mucho: revisa la unidad antes de actualizar.</span>' : '') +
    (puedeArea(p)
      ? scMarca('act', l.act, 'Actualizar precio: ' + fEur.format(p.precio) + ' → ' + fEur.format(l.precio))
      : '<span class="hint" style="color:var(--warn)">Precio distinto (' + fEur.format(p.precio) + ' en Precios → ' + fEur.format(l.precio) + '): ' + PEND_TXT + '.</span>') +
    (otro ? '<span class="hint" style="color:var(--warn)">Ojo: en Precios es de ' + esc(p.proveedor) + '.</span>' : '')
  );
}
function notaLinea0(l) {
  const p = prod(l.pid);
  if (p)
    return (l.porParecido ? '<span class="hint">Enlazado por parecido con «' + esc(p.nombre) + '».</span>' + scBoton('sc-noes', 'No es este') : '') + precioHTML(l, p);
  if (!l.nombre.trim()) return '<span class="hint">No está en Precios</span>';
  const z = zonaEscaneo(),
    q0 = callada(l, 'parecido') || (l.dijoNo && l.dijoNo.parecido) ? null : parecidoProv(l.nombre, escaneo.proveedor),
    /* El que se está renombrando no se sugiere como «otro parecido» */
    s = q0 && q0.id !== l.antes ? q0 : null,
    usar = s ? scBoton('sc-usar', '¿Es «' + esc(s.nombre) + '»? Usar ese', ' data-id="' + esc(s.id) + '"') : '',
    crear = puedeArea(z) ? 'crearlo en ' + ZONATXT[z] : 'pedir al encargado que lo cree',
    ant = l.antes ? prod(l.antes) : null;
  /* Se ha cambiado el nombre de una línea enlazada: renombrar el producto o crear otro */
  if (ant && puedeArea(ant) && !callada(l, 'renombrar')) {
    const n = 'scm-' + escaneo.lineas.indexOf(l),
      op = (v, t) => '<label class="check"><input type="radio" name="' + n + '" data-sc="modo" value="' + v + '"' + (l.modo === v ? ' checked' : '') + '> ' + t + '</label>';
    return (
      op('renombrar', 'Cambiar el nombre de «' + esc(ant.nombre) + '» en Precios') +
      op('nuevo', 'Es otro producto') +
      (l.modo === 'renombrar' ? precioHTML(l, ant) : scMarca('nuevo', l.nuevo, 'No está en Precios: ' + crear)) +
      usar
    );
  }
  if (callada(l, 'nuevo') && !l.forzado) return scBoton('sc-crear', 'Añadir a Precios') + usar;
  return scMarca('nuevo', l.nuevo, 'No está en Precios: ' + crear) + usar;
}
/* Lo que se propuso y no se aceptó en esta línea */
function rechazos(l) {
  const no = [],
    d = l.dijoNo || {},
    o = l.ofrecido || {},
    p = prodDeLinea(l);
  const s = !l.pid && !callada(l, 'parecido') ? parecidoProv(l.nombre, escaneo.proveedor) : null;
  if (d.parecido || (s && s.id !== l.antes)) no.push('parecido');
  if (!l.pid && o.nuevo && !l.nuevo && !(l.antes && l.modo === 'renombrar')) no.push('nuevo');
  if (p && o.act && !l.act) no.push('act');
  if (p && o.pasar && !l.pasar) no.push('pasar');
  if (l.alt && !l.conv && !callada(l, 'conv')) no.push('conv');
  if (l.antes && l.modo === 'nuevo' && prod(l.antes) && puedeArea(prod(l.antes))) no.push('renombrar');
  return no;
}
function vEscaneo() {
  const e = escaneo;
  if (e.estado === 'leyendo')
    return (
      '<section class="card estado"><strong>Leyendo el albarán…</strong><span>' +
      e.n +
      (e.n === 1 ? ' archivo' : ' archivos') +
      (e.repaso ? '. Leyéndolo con más cuidado: puede tardar más de un minuto.' : '. Tarda unos segundos.') +
      ' <b id="sc-seg">' + Math.round((Date.now() - (e.desde || Date.now())) / 1000) + ' s</b></span><div class="acciones"><button class="btn" type="button" data-act="sc-cancelar">Cancelar</button></div></section>'
    );
  if (e.estado === 'error')
    return (
      '<section class="card estado"><strong>No se pudo leer</strong><span>' +
      esc(e.msg) +
      '</span><div class="acciones"><button class="btn primary" type="button" data-act="escanear">Probar con otro archivo</button><button class="btn" type="button" data-act="sc-cancelar">Cancelar</button></div></section>'
    );
  return (
    '<form id="form-scan" class="col" novalidate><section class="card"><h2>Revisa el albarán</h2>' +
    (e.cola ? '<p class="hint"><b>De la cola</b> · quedan ' + Math.max(0, colaVista().length - 1) + ' más por revisar.</p>' : '') +
    '<p class="hint">Comprueba lo que leyó la IA antes de guardar. Puedes corregir cualquier dato: la app lo recordará la próxima vez.</p>' +
    '<div class="ficha"><div class="field"><label for="sc-prov">Proveedor</label><input id="sc-prov" data-scg="proveedor" type="text" list="dl-proveedores" autocomplete="off" value="' +
    esc(e.proveedor) +
    '"></div>' +
    '<div class="field"><label for="sc-fecha">Fecha</label><input id="sc-fecha" data-scg="fecha" type="date" value="' +
    esc(e.fecha) +
    '"></div>' +
    '<div class="field"><label for="sc-alb">Nº de albarán</label><input id="sc-alb" data-scg="albaran" type="text" autocomplete="off" value="' +
    esc(e.albaran) +
    '"></div>' +
    '<div class="field"><label for="sc-imp">Importe sin IVA €</label><input class="num" id="sc-imp" data-scg="importe" type="text" inputmode="decimal" value="' +
    esc(show(e.importe)) +
    '"></div>' +
    '<div class="field"><label for="sc-zona">Zona</label><select id="sc-zona" data-scg="area">' + opsZona(zonaEscaneo()) + '</select></div>' +
    '<div class="field"><label for="sc-rec">Recibido por *</label><input id="sc-rec" data-scg="recibe" type="text" list="dl-equipo" autocomplete="off" value="' + esc(e.recibe || '') + '"></div></div>' +
    (e.archivos && e.archivos.length
      ? '<p class="hint">' + ICO_CLIP + ' Se guardará ' + (e.archivos.length === 1 ? 'el archivo' : 'los ' + e.archivos.length + ' archivos') + ' como prueba: ' + esc(e.archivos.map((f) => f.name).join(', ')) + '</p>'
      : '') +
    (e.total ? '<p class="hint">Total con IVA en el albarán: ' + fEur.format(e.total) + '</p>' : '') +
    (e.cuadra === false
      ? '<p class="aviso">' +
        (e.base > 0 ? 'Las líneas leídas suman ' + fEur.format(e.suma) + ' y el albarán dice ' + fEur.format(e.base) + '.' : 'Falta algún dato en las líneas.') +
        ' Revísalas o pide otra lectura (tarda más y se pierden los cambios hechos aquí). <button class="link" type="button" data-act="sc-releer">Leer otra vez con más cuidado</button></p>'
      : '') +
    '</section>' +
    '<div id="sc-extra" class="col">' + scExtraHTML() + '</div>' +
    '<section class="card"><h3>' +
    e.lineas.length +
    (e.lineas.length === 1 ? ' línea' : ' líneas') +
    '</h3><div class="rows">' +
    e.lineas
      .map(
        (l, k) =>
          '<div class="sc-l" data-k="' +
          k +
          '"><span class="hint">' +
          esc(l.desc) +
          '</span><div class="sc-g' + (l.caja ? ' con-caja' : '') + '"><div class="field"><label for="scn-' +
          k +
          '">Producto</label><input id="scn-' +
          k +
          '" data-sl="nombre" type="text" list="dl-solo-prod" autocomplete="off" value="' +
          esc(l.nombre) +
          '"></div>' +
          '<div class="field"><label for="scc-' +
          k +
          '">' + (l.caja ? 'Cajas' : 'Cantidad') + '</label><input class="num" id="scc-' +
          k +
          '" data-sl="cantidad" type="text" inputmode="decimal" value="' +
          esc(show(l.caja ? l.caja.cajas : l.cantidad)) +
          '"></div>' +
          '<div class="field"><label for="scp-' +
          k +
          '">Precio</label><div class="precio"><input class="num" id="scp-' +
          k +
          '" data-sl="precio" type="text" inputmode="decimal" value="' +
          esc(show(l.caja ? l.caja.precio : l.precio)) +
          '"><select data-sl="unidad" aria-label="Unidad">' +
          /* «Caja» se ofrece en barra */
          (l.caja || zonaEscaneo() === 'barra' ? ['kg', 'l', 'ud', 'caja'] : ['kg', 'l', 'ud'])
            .map((x) => '<option value="' + x + '"' + (x === (l.caja ? 'caja' : l.unidad) ? ' selected' : '') + '>' + (x === 'caja' ? '€/caja' : UDP[x]) + '</option>')
            .join('') +
          '</select></div></div>' +
          '<button class="icon" type="button" data-act="sc-quitar" aria-label="Quitar línea">×</button></div>' +
          (l.caja
            ? '<div class="sc-caja">' + campoCaja('sccn-' + k, 'data-sl="cn"', 'Unidades por caja', l.caja.n, '24') + campoCaja('sccm-' + k, 'data-sl="cml"', 'ml por unidad', l.caja.ml, '330') + '</div>'
            : '') +
          '<div class="sc-n" data-out="n">' +
          notaLinea(l) +
          '</div></div>',
      )
      .join('') +
    '</div></section>' +
    '<div class="acciones"><button class="btn primary" type="submit">' + (e.cola ? 'Guardar y seguir' : 'Guardar compra') + '</button>' +
    (e.cola ? '<button class="btn" type="button" data-act="sc-luego">Dejar para luego</button>' : '') +
    '<button class="btn" type="button" data-act="sc-cancelar">' + (e.cola ? 'Descartar este' : 'Descartar') + '</button></div></form>'
  );
}
async function guardarEscaneo() {
  const e = escaneo;
  if (e.guardando) return;
  if (!e.proveedor.trim()) {
    toast('Escribe el proveedor.');
    $('sc-prov').focus();
    return;
  }
  if (!String(e.recibe || '').trim()) {
    toast('Escribe quién recibió la mercancía.');
    $('sc-rec').focus();
    return;
  }
  const sinN = e.lineas.findIndex((l) => l.caja && !(l.caja.n > 0));
  if (sinN >= 0) {
    toast('Escribe cuántas unidades trae la caja.');
    if ($('sccn-' + sinN)) $('sccn-' + sinN).focus();
    return;
  }
  e.guardando = true;
  let act = 0,
    nue = 0,
    pas = 0,
    ren = 0,
    fuera = 0;
  const lineas = [],
    pend = [],
    pid0 = Date.now().toString(36),
    zona = zonaEscaneo();
  e.lineas.forEach((l, k) => {
    const no = rechazos(l);
    let p = prod(l.pid);
    /* Renombrar el producto desde el albarán */
    if (!p && l.antes && l.modo === 'renombrar' && l.nombre.trim()) {
      const a = prod(l.antes);
      if (a && puedeArea(a) && !prodPorNombre(l.nombre)) {
        a.nombre = l.nombre.trim();
        guardar('productos', a, true);
        sucio();
        p = a;
        ren++;
      }
    }
    if (!p && l.nuevo && l.nombre.trim()) {
      /* Si ya hay uno con ese nombre (por ejemplo, repetido en este albarán), la línea se enlaza a él */
      p = prodPorNombre(l.nombre);
      if (!p && puedeArea(zona)) {
        p = crearProd(l.nombre, e.proveedor, l.precio, l.unidad, zona);
        nue++;
      } else if (!p) pend.push({ id: pid0 + k, tipo: 'nuevo', k: lineas.length, nombre: l.nombre.trim(), unidad: l.unidad, precio: l.precio, area: zona });
    } else if (p && !puedeArea(p)) {
      /* Cocina sube el albarán tal cual; lo que cambia Precios lo aprueba el encargado */
      if (p.unidad !== l.unidad) {
        if (l.precio > 0 && !callada(l, 'pasar')) pend.push({ id: pid0 + k, tipo: 'formato', k: lineas.length, pid: p.id, nombre: p.nombre, unidad: l.unidad, precio: l.precio, de: p.unidad });
      } else if (l.precio > 0 && Math.abs(p.precio - l.precio) >= 0.005 && !callada(l, 'act')) pend.push({ id: pid0 + k, tipo: 'precio', k: lineas.length, pid: p.id, nombre: p.nombre, unidad: l.unidad, precio: l.precio, de: p.precio });
    } else if (p) {
      if (l.pasar && p.unidad === 'ud' && l.conv && l.unidad !== 'ud') {
        convertirProducto(p, l.unidad, cvCalculo(p.precio, 'ud', l.unidad, l.conv.c));
        pas++;
      }
      if (l.act && p.unidad === l.unidad && cambiarPrecio(p, l.precio)) act++;
    } else fuera++;
    /* El producto recuerda de cuántas unidades es su caja */
    if (p && l.caja && l.caja.n > 1 && puedeArea(p) && (!p.caja || p.caja.n !== l.caja.n || p.caja.ml !== l.caja.ml)) {
      p.caja = { n: l.caja.n, ml: l.caja.ml };
      guardar('productos', p, true);
    }
    lineas.push({
      nombre: p ? p.nombre : l.nombre,
      productoId: p ? p.id : '',
      cantidad: l.cantidad,
      unidad: l.unidad,
      precio: l.precio,
      desc: l.desc,
      conv: l.conv,
      caja: l.caja,
      sinCaja: l.sinCaja,
      no: no,
    });
  });
  const c = nCompra({
    id: nuevoId('compras'),
    fecha: e.fecha || hoy(),
    proveedor: e.proveedor.trim(),
    albaran: e.albaran,
    importe: e.importe || suma(lineas, (l) => l.cantidad * l.precio),
    lineas: lineas,
    recibe: String(e.recibe).trim(),
    creado: new Date().toISOString(),
    por: miId || '',
    pendientes: pend,
    area: zona,
  });
  /* Primero la prueba: así la compra se guarda ya con su foto o documento */
  if (e.archivos && e.archivos.length) {
    const b = q($('vista'), '#form-scan [type="submit"]');
    if (b) {
      b.disabled = true;
      b.textContent = 'Guardando la prueba…';
    }
    const base = c.archivos.length;
    (await enParalelo(e.archivos, async (f, k) => {
      try {
        return await subirArchivo(c, base + k, await prepararArchivo(f));
      } catch (er) {
        toast(er.message || 'No se pudo guardar un archivo.');
        return null;
      }
    }, 3)).forEach((f) => {
      if (f) c.archivos.push(f);
    });
  }
  S.compras.push(c);
  guardar('compras', c, true);
  enlazarPedido(c);
  escaneo = null;
  mesM = c.fecha.slice(0, 7);
  pintarListas();
  vCompras();
  toast(
    'Albarán guardado en ' + ZONATXT[zona] +
      (act ? ' · ' + act + (act === 1 ? ' precio actualizado' : ' precios actualizados') : '') +
      (nue ? ' · ' + nue + (nue === 1 ? ' producto nuevo' : ' productos nuevos') : '') +
      (ren ? ' · ' + ren + (ren === 1 ? ' nombre cambiado' : ' nombres cambiados') : '') +
      (pas ? ' · ' + pas + (pas === 1 ? ' producto pasado a kg/L' : ' productos pasados a kg/L') : '') +
      (fuera ? ' · ' + fuera + (fuera === 1 ? ' línea se guardó sin entrar en Precios' : ' líneas se guardaron sin entrar en Precios') : '') +
      (pend.length ? ' · ' + pend.length + (pend.length === 1 ? ' cambio queda pendiente' : ' cambios quedan pendientes') + ' de aprobar' : ''),
  );
  if (e.cola) trasGuardarCola(e.cola);
}
