/* ---- Etiquetas de producción (51 × 26 mm, impresora térmica en blanco y negro) ----
   Se sacan de cualquier plato o elaboración de la carta, o de una etiqueta guardada aquí mismo
   (para lo que aún no está en la app). Todo se puede retocar antes de imprimir.
   Imprimir: desde el móvil (AirPrint en iPhone, Brother Print Service en Android) o directo con
   un toque a través del «puente de impresión» del restaurante. */
const masDias = (f, d) => {
  const x = new Date(f + 'T12:00:00');
  x.setDate(x.getDate() + d);
  return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate());
};
const fCorta = (s) => {
  const d = new Date(s + 'T12:00:00');
  return isNaN(d) ? '' : pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
};
const fEt = (s) => {
  const d = new Date(s + 'T12:00:00');
  return isNaN(d) ? '' : pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + String(d.getFullYear()).slice(2);
};
const CONSERVA = ['Refrigerado 0-4 °C', 'Congelado -18 °C', 'Descongelado 0-4 °C', 'Abierto 0-4 °C', 'Ambiente fresco y seco'];
const ET_W = 51,
  ET_H = 26; // milímetros del rollo
/* ---- Formatos: qué datos lleva la etiqueta y lo grande que sale el nombre ----
   Hay tres de serie y cada restaurante puede crear los suyos (se guardan en «etiquetas» con tipo 'formato'). */
const TODOS_CAMPOS = { elab: true, cad: true, alg: true, cons: true, nota: true, lote: true, resp: true };
const FMT_BASE = [
  { id: 'std', nombre: 'Etiqueta', campos: TODOS_CAMPOS, tit: 'l', centro: false, base: true },
  { id: 'nombre', nombre: 'Nombre', campos: {}, tit: 'xl', centro: true, base: true },
  { id: 'nomcad', nombre: 'Nombre y caducidad', campos: { cad: true }, tit: 'xl', centro: true, base: true },
  { id: 'compacta', nombre: 'Compacta', campos: TODOS_CAMPOS, tit: 'm', centro: false, base: true },
];
const CAMPO_TXT = { elab: 'Elaborado', cad: 'Caducidad', alg: 'Alérgenos', cons: 'Conservación', nota: 'Nota', lote: 'Lote', resp: 'Responsable' };
const TIT_TXT = { m: 'Normal', l: 'Grande', xl: 'Enorme' };
const formatosEt = () => FMT_BASE.concat(ordenados(S.etiquetas.filter((e) => e.tipo === 'formato')).map((e) => Object.assign({}, e, { id: 'e:' + e.id, doc: e })));
const fmtDe = (id) => formatosEt().find((f) => f.id === id) || FMT_BASE[0];
const fmtActual = () => fmtDe(et.fmt || mem('bbc.etFmt') || 'std');
/* Lo que se ve en la vista previa: el borrador del editor si está abierto */
const fmtVista = () => et.edFmt || fmtActual();

/* ---- Tamaño del nombre: el más grande que quepa (lo usan la vista previa, el PDF y la impresión) ---- */
let ctxEt = null;
const medidor = () => ctxEt || (ctxEt = document.createElement('canvas').getContext('2d'));
const MM = 0.3528; // 1 punto tipográfico en mm
function partir(g, t, w) {
  const out = [];
  let ln = '';
  String(t)
    .split(/\s+/)
    .filter(Boolean)
    .forEach((x) => {
      /* Una palabra que no cabe sola se corta por letras */
      while (g.measureText(x).width > w && x.length > 1) {
        let k = x.length - 1;
        while (k > 1 && g.measureText((ln ? ln + ' ' : '') + x.slice(0, k)).width > w) k--;
        if (ln && g.measureText(ln + ' ' + x.slice(0, k)).width > w) {
          out.push(ln);
          ln = '';
          continue;
        }
        out.push((ln ? ln + ' ' : '') + x.slice(0, k));
        ln = '';
        x = x.slice(k);
      }
      const p = ln ? ln + ' ' + x : x;
      if (g.measureText(p).width > w && ln) {
        out.push(ln);
        ln = x;
      } else ln = p;
    });
  if (ln) out.push(ln);
  return out;
}
function tituloEt(n, f, altoMm) {
  const g = medidor(),
    anchoPt = (ET_W - 3.2) / MM,
    tope = { m: 11, l: 15, xl: 60 }[f.tit] || 15,
    maxL = f.tit === 'xl' ? 3 : 2,
    palabras = String(n).split(/\s+/).filter(Boolean);
  for (let pt = tope; pt >= 7; pt -= pt > 20 ? 2 : 0.5) {
    g.font = '800 ' + pt + 'px Arial,Helvetica,sans-serif';
    /* Mejor más pequeña que cortar una palabra por la mitad */
    if (pt > 9 && palabras.some((x) => g.measureText(x).width > anchoPt)) continue;
    const l = partir(g, n, anchoPt);
    if (l.length <= maxL && l.length * pt * 1.08 * MM <= altoMm) return { pt: pt, lineas: l };
  }
  g.font = '800 7px Arial,Helvetica,sans-serif';
  const l = partir(g, n, anchoPt);
  if (l.length > maxL) {
    l.length = maxL;
    l[maxL - 1] = l[maxL - 1].replace(/\s*\S{0,3}$/, '') + '…';
  }
  return { pt: 7, lineas: l };
}
/* Qué bloques van debajo del nombre y cuánto alto ocupan (mm) */
function piezasEt(d, f) {
  const c = f.campos || {},
    alg = d.alg.length ? 'ALÉRGENOS: ' + algTxt(d.alg).toUpperCase() : 'SIN ALÉRGENOS',
    izq = [c.cons ? d.conserva : '', c.nota ? d.nota : ''].filter(Boolean).join(' · '),
    der = [c.lote ? d.lote : '', c.resp && d.resp ? d.resp.toUpperCase().slice(0, 14) : ''].filter(Boolean).join(' · ');
  const r = { fila: c.elab || c.cad, alg: c.alg ? alg : '', algL: 0, izq: izq, der: der, pie: !!(izq || der), alto: 0 };
  if (r.alg) {
    const g = medidor();
    g.font = '700 6.5px Arial,Helvetica,sans-serif';
    r.algL = Math.min(2, partir(g, r.alg, (ET_W - 3.2) / MM).length);
  }
  r.alto = (r.fila ? 4.9 : 0) + r.algL * 2.5 + (r.pie ? 2.9 : 0);
  return r;
}
const ALTO_LIBRE = ET_H - 1.2 - 1.0; // alto útil del rollo menos márgenes

/* ---- De dónde sale cada etiqueta: un plato/elaboración de la carta o una etiqueta guardada ---- */
function origenDe(ref) {
  if (!ref || ref === 'nueva') return null;
  if (ref.indexOf('e:') === 0) {
    const x = S.etiquetas.find((e) => e.id === ref.slice(2) && !e.tipo);
    return x ? { tipo: 'e', x: x } : null;
  }
  if (ref.indexOf('pr:') === 0) {
    const x = prod(ref.slice(3));
    return x ? { tipo: 'r', x: x } : null;
  }
  const p = plato(ref);
  return p ? { tipo: 'p', x: p } : null;
}
const origenEt = () => origenDe(et.id);
function datosDe(ref, ed, copias) {
  const o = origenDe(ref);
  if (!o && ref !== 'nueva') return null;
  ed = ed || {};
  const b = !o
    ? { nombre: '', dias: 3, alg: [], conserva: CONSERVA[0], nota: '' }
    : o.tipo === 'e'
      ? { nombre: o.x.nombre, dias: o.x.dias, alg: o.x.alergenos.slice(), conserva: o.x.conserva || CONSERVA[0], nota: o.x.nota }
      : o.tipo === 'r'
        ? { nombre: o.x.nombre, dias: 3, alg: (o.x.alergenos || []).slice(), conserva: CONSERVA[0], nota: '' }
        : { nombre: o.x.nombre, dias: o.x.caducidad > 0 ? o.x.caducidad : 3, alg: algDe(o.x), conserva: CONSERVA[0], nota: '' };
  const d = Object.assign(b, ed),
    dias = Math.max(0, Math.round(Number(d.dias) || 0));
  return {
    p: o && o.tipo === 'p' ? o.x : null,
    e: o && o.tipo === 'e' ? o.x : null,
    nombre: String(d.nombre || ''),
    elab: et.fecha,
    dias: dias,
    cad: masDias(et.fecha, dias),
    alg: d.alg,
    conserva: d.conserva,
    nota: d.nota,
    resp: et.resp,
    lote: 'L' + et.fecha.slice(2).replace(/-/g, ''),
    copias: Math.min(50, Math.max(1, Math.round(copias || 1))),
  };
}
/* La etiqueta en HTML, al tamaño exacto del rollo: solo negro sobre blanco */
function etiquetaHTML(d, f) {
  f = f || d.f || fmtActual();
  const n = d.nombre || 'Sin nombre',
    pz = piezasEt(d, f),
    soloNombre = !pz.alto,
    t = tituloEt(n, f, ALTO_LIBRE - pz.alto - (pz.alto ? 0.6 : 0)),
    c = f.campos || {};
  return (
    '<div class="et51' + (soloNombre ? ' solo' : '') + (f.centro ? ' centro' : '') + '">' +
    '<div class="e-n" style="font-size:' + t.pt + 'pt">' + t.lineas.map((l) => '<span>' + esc(l) + '</span>').join('') + '</div>' +
    (pz.fila
      ? '<div class="e-f' + (c.elab ? '' : ' sin-elab') + '">' + (c.elab ? '<span>ELAB <b>' + fEt(d.elab) + '</b></span>' : '') + (c.cad ? '<span class="e-cad">CAD ' + fEt(d.cad) + '</span>' : '') + '</div>'
      : '') +
    (pz.alg ? '<div class="e-a">' + esc(pz.alg) + '</div>' : '') +
    (pz.pie ? '<div class="e-p"><span>' + esc(pz.izq) + '</span><span>' + esc(pz.der) + '</span></div>' : '') +
    '</div>'
  );
}
/* El modo lo decide el restaurante (quien gestiona); un teléfono puede salirse solo para él */
const modoAqui = () => {
  const o = mem('bbc.impAqui');
  return o === 'movil' || o === 'directo' ? o : '';
};
const modoImp = () => modoAqui() || (S.ajustes.impMod === 'directo' ? 'directo' : 'movil');
/* ---- Al escribir el nombre: sugerencias de platos, elaboraciones, productos y etiquetas guardadas ---- */
function sugerenciasEt(q) {
  q = norm(q || '').trim();
  if (!q) return [];
  const todo = []
    .concat(S.etiquetas.filter((e) => !e.tipo && enArea(e)).map((e) => ({ ref: 'e:' + e.id, n: e.nombre, t: 'Etiqueta guardada' })))
    .concat(S.platos.filter((p) => enArea(p)).map((p) => ({ ref: p.id, n: p.nombre, t: p.base ? 'Elaboración' : 'Plato' })))
    .concat(S.productos.filter((p) => enArea(p)).map((p) => ({ ref: 'pr:' + p.id, n: p.nombre, t: 'Producto' })));
  const empieza = [],
    palabra = [],
    contiene = [];
  todo.forEach((x) => {
    const n = norm(x.n);
    if (n.indexOf(q) === 0) empieza.push(x);
    else if (n.indexOf(' ' + q) >= 0) palabra.push(x);
    else if (q.length > 2 && n.indexOf(q) > 0) contiene.push(x);
  });
  const orden = (l) => l.sort((a, z) => a.n.localeCompare(z.n, 'es'));
  return orden(empieza).concat(orden(palabra), orden(contiene)).slice(0, 8);
}
/* ---- Tanda: varias etiquetas distintas, cada una con sus copias, que salen de una vez ----
   Se guarda en este móvil (si cierras la app sigue ahí). Puede venir de una lista por estación. */
function tandaEt() {
  if (!et.tanda) {
    let t = null;
    try {
      t = JSON.parse(mem('bbc.tanda') || 'null');
    } catch (e) {}
    et.tanda = t && Array.isArray(t.items) ? t : { lista: '', items: [] };
  }
  return et.tanda;
}
const guardaTanda = () => mem('bbc.tanda', JSON.stringify(tandaEt()));
const listasEt = () => ordenados(S.etiquetas.filter((e) => e.tipo === 'lista' && enArea(e)));
const listaDe = (id) => S.etiquetas.find((e) => e.tipo === 'lista' && e.id === id);
const totalTanda = () => tandaEt().items.reduce((a, i) => a + (datosDe(i.ref, i.ed, 1) ? i.n : 0), 0);
function aTanda(ref, ed, n, f) {
  const t = tandaEt(),
    nom = (ed && ed.nombre) || '',
    i = t.items.find((x) => x.ref === ref && ((x.ed && x.ed.nombre) || '') === nom && x.f === f);
  if (i) i.n = Math.min(50, i.n + n);
  else t.items.push({ ref: ref, ed: ed || {}, n: Math.min(50, n), f: f });
  guardaTanda();
}
function cargarLista(l) {
  et.tanda = {
    lista: l.id,
    items: l.items.map((i) => ({ ref: i.ref, ed: Object.assign(i.nombre ? { nombre: i.nombre } : {}, i.ed || {}), n: i.n, f: i.f || l.formato || 'std' })),
  };
  guardaTanda();
}
/* Lo que hay que imprimir de la tanda: una entrada por etiqueta distinta, con sus copias */
function piezasTanda() {
  return tandaEt()
    .items.filter((i) => i.n > 0)
    .map((i) => {
      const d = datosDe(i.ref, i.ed, i.n);
      if (!d || !d.nombre.trim()) return null;
      d.f = fmtDe(i.f);
      return d;
    })
    .filter(Boolean);
}
function opcionesFmt(sel) {
  return formatosEt()
    .map((f) => '<option value="' + esc(f.id) + '"' + (f.id === sel ? ' selected' : '') + '>' + esc(f.nombre) + '</option>')
    .join('');
}
/* ---- Pantalla de etiquetas: un toque por producto y un solo botón de imprimir ----
   Arriba, cómo está la impresora. En el centro, «las de siempre» (o una lista guardada) con − y ＋.
   Tocando un nombre se abre para cambiarlo. Abajo, el único «Imprimir». Lo demás va en «Ajustes». */
const MAX_FILAS = 8;
const usoEt = () => {
  try {
    return JSON.parse(mem('bbc.etUso') || '{}') || {};
  } catch (e) {
    return {};
  }
};
function apuntaUso(items) {
  const u = usoEt();
  items.forEach((i) => {
    if (i.n > 0 && i.ref !== 'nueva') u[i.ref] = (u[i.ref] || 0) + i.n;
  });
  mem('bbc.etUso', JSON.stringify(u));
}
/* Lo más impreso en este móvil primero; después, las etiquetas guardadas y las elaboraciones */
function habituales() {
  const u = usoEt(),
    vistos = new Set(),
    l = [];
  const mete = (ref, n, peso) => {
    if (vistos.has(ref)) return;
    vistos.add(ref);
    l.push({ ref: ref, n: n, peso: peso });
  };
  S.etiquetas.filter((e) => !e.tipo && enArea(e)).forEach((e) => mete('e:' + e.id, e.nombre, 2));
  S.platos.filter((p) => p.base && enArea(p)).forEach((p) => mete(p.id, p.nombre, 1));
  Object.keys(u).forEach((ref) => {
    const o = origenDe(ref);
    if (o && enArea(o.x)) mete(ref, o.x.nombre, 0);
  });
  return l.sort((a, z) => (u[z.ref] || 0) - (u[a.ref] || 0) || z.peso - a.peso || a.n.localeCompare(z.n, 'es')).slice(0, MAX_FILAS);
}
/* Las filas que se ven: cada una con su línea de la tanda (o sin ella todavía) */
function filasEt() {
  const t = tandaEt();
  if (t.lista) return t.items.map((i) => ({ ref: i.ref, i: i }));
  const hab = habituales(),
    usadas = new Set();
  const deHabitual = hab.map((h) => {
    const i = t.items.find((x) => x.ref === h.ref && !(x.ed && x.ed.nombre) && !usadas.has(x));
    if (i) usadas.add(i);
    return { ref: h.ref, i: i || null };
  });
  return t.items.filter((i) => !usadas.has(i)).map((i) => ({ ref: i.ref, i: i })).concat(deHabitual);
}
/* La línea de la tanda de una fila; si todavía no existe, se crea con 0 copias */
function lineaEt(k) {
  const f = (et.filas || [])[k];
  if (!f) return null;
  if (!f.i) {
    f.i = { ref: f.ref, ed: {}, n: 0, f: fmtActual().id };
    tandaEt().items.push(f.i);
    guardaTanda();
  }
  return f.i;
}
/* Lo que enseña la vista previa: la fila abierta (o el borrador de un formato) */
function datosEt() {
  const i = et.abierta;
  const d = i ? datosDe(i.ref, i.ed, i.n || 1) : null;
  if (!d) return null;
  d.f = et.edFmt || fmtDe(i.f);
  return d;
}
const textoImprimir = (n) => (!n ? 'Elige cuántas con ＋' : n === 1 ? 'Imprimir 1 etiqueta' : 'Imprimir ' + n + ' etiquetas');
function pintarBoton() {
  const b = $('et-imp'),
    n = totalTanda();
  if (!b) return;
  b.textContent = textoImprimir(n);
  b.disabled = !n;
}
function pintarEt() {
  const d = datosEt(),
    o = $('et-prev');
  if (o)
    o.innerHTML = d
      ? '<div class="et-zoom">' + etiquetaHTML(d) + '</div><p class="hint">Caduca el ' + esc(fCorta(d.cad)) + ' · ' + ET_W + ' × ' + ET_H + ' mm</p>'
      : '';
  const fila = document.querySelector('.et-fila.abierta .et-sub');
  if (fila && d) fila.textContent = subEt(d);
  const nom = document.querySelector('.et-fila.abierta .et-nom b');
  if (nom && d) nom.textContent = d.nombre || 'Sin nombre';
  pintarBoton();
}
const subEt = (d) => d.dias + (d.dias === 1 ? ' día' : ' días') + ' · caduca ' + fCorta(d.cad).slice(0, 5);
function editorHTML(i) {
  const d = datosDe(i.ref, i.ed, i.n || 1),
    o = origenDe(i.ref),
    puedo = puede(1),
    cambiada = o && Object.keys(i.ed || {}).length;
  return (
    '<div class="et-edit" id="form-et"><div id="et-prev" class="et-prev"></div>' +
    '<label class="et-campo ancho">Nombre en la etiqueta<input data-ef="nombre" type="text" maxlength="60" autocomplete="off" value="' + esc(d.nombre) + '"></label>' +
    '<label class="et-campo">Días de vida<input class="num" data-ef="dias" type="text" inputmode="numeric" value="' + d.dias + '"></label>' +
    '<label class="et-campo">Elaborado el<input id="et-fecha" type="date" value="' + esc(et.fecha) + '"></label>' +
    '<details class="et-mas ancho"' + (et.mas ? ' open' : '') + '><summary>Conservación, alérgenos y más</summary><div class="et-edit">' +
    '<label class="et-campo">Conservación<input data-ef="conserva" type="text" list="dl-conserva" maxlength="30" value="' + esc(d.conserva) + '"></label>' +
    '<label class="et-campo">Responsable<input id="et-resp" type="text" autocomplete="off" maxlength="30" value="' + esc(et.resp) + '"></label>' +
    '<label class="et-campo">Nota corta<input data-ef="nota" type="text" maxlength="24" value="' + esc(d.nota) + '" placeholder="Sin sal, vegano…"></label>' +
    '<label class="et-campo">Formato<select data-ef="f">' + opcionesFmt(i.f) + '</select></label>' +
    '<div class="ancho col" style="gap:6px"><span class="lbl">Alérgenos' + (o && o.tipo === 'p' ? ' (de la ficha)' : '') + '</span><div class="togs">' + algBtns(d.alg, 'et-alg') + '</div></div>' +
    '<datalist id="dl-conserva">' + CONSERVA.map((c) => '<option value="' + esc(c) + '"></option>').join('') + '</datalist></div></details>' +
    '<div class="et-acc ancho"><button class="btn" type="button" data-act="et-listo">Listo</button>' +
    (puedo ? '<button class="link" type="button" data-act="et-guardar">' + (o && o.tipo === 'e' ? 'Guardar cambios' : 'Guardar para otro día') + '</button>' : '') +
    '<button class="link" type="button" data-act="et-pdf">PDF</button>' +
    (cambiada ? '<button class="link" type="button" data-act="et-deshacer">Datos de la ficha</button>' : '') +
    '<button class="link" type="button" data-act="et-quitar">Quitar</button>' +
    (o && o.tipo === 'e' && puedo ? '<button class="link" type="button" data-act="et-borrar" style="color:var(--crit)">Borrar etiqueta</button>' : '') +
    '</div><p class="hint ancho" id="et-msg" aria-live="polite"></p></div>'
  );
}
function filaEtHTML(f, k) {
  const i = f.i,
    d = datosDe(f.ref, i ? i.ed : {}, 1),
    n = i ? i.n : 0,
    abierta = !!i && i === et.abierta,
    nom = d ? d.nombre || 'Sin nombre' : 'Etiqueta borrada';
  return (
    '<li class="et-fila' + (n ? ' con' : '') + (abierta ? ' abierta' : '') + '"><div class="et-linea">' +
    '<button type="button" class="et-nom" data-act="et-abrir" data-k="' + k + '" aria-expanded="' + abierta + '"><b>' + esc(nom) + '</b><span class="et-sub">' + (d ? esc(subEt(d)) : 'Ya no existe') + '</span></button>' +
    '<span class="et-cant"><button type="button" class="et-b" data-act="et-menos" data-k="' + k + '" aria-label="Una menos de ' + esc(nom) + '">−</button>' +
    '<input class="num et-n" data-etn="' + k + '" type="text" inputmode="numeric" value="' + n + '" aria-label="Copias de ' + esc(nom) + '">' +
    '<button type="button" class="et-b et-sumar" data-act="et-mas" data-k="' + k + '" aria-label="Una más de ' + esc(nom) + '">＋</button></span></div>' +
    (abierta && d ? editorHTML(i) : '') +
    '</li>'
  );
}
function pintarSug(q) {
  const o = $('et-sug');
  if (!o) return;
  const txt = String(q || '').trim(),
    l = sugerenciasEt(txt),
    exacta = l.some((x) => norm(x.n) === norm(txt));
  if (!txt) {
    o.hidden = true;
    o.innerHTML = '';
    return;
  }
  o.innerHTML =
    l.map((x) => '<button type="button" role="option" data-act="et-sug" data-ref="' + esc(x.ref) + '"><b>' + esc(x.n) + '</b><small>' + x.t + '</small></button>').join('') +
    (exacta ? '' : '<button type="button" role="option" data-act="et-sug" data-ref="nueva"><b>＋ Crear «' + esc(txt) + '»</b><small>Etiqueta nueva</small></button>');
  o.hidden = false;
}
const listasHTML = () => {
  const ls = listasEt(),
    t = tandaEt();
  if (!ls.length) return '';
  return (
    '<div class="et-listas" role="group" aria-label="Listas por estación"><button type="button" class="chipg" data-act="et-lista" data-id="" aria-pressed="' + !t.lista + '">Las de siempre</button>' +
    ls.map((l) => '<button type="button" class="chipg" data-act="et-lista" data-id="' + esc(l.id) + '" aria-pressed="' + (t.lista === l.id) + '">' + esc(l.nombre) + '</button>').join('') +
    '</div>'
  );
};
function ajustesEtHTML() {
  const t = tandaEt(),
    lista = t.lista ? listaDe(t.lista) : null,
    puedo = puede(1),
    hay = totalTanda() > 0;
  return (
    '<details class="card et-ajustes" id="et-ajustes"' + (et.ajustes ? ' open' : '') + '><summary><b>Listas, formato e impresora</b></summary><div class="col">' +
    '<div class="acciones">' +
    (puedo && lista ? '<button class="btn small" type="button" data-act="et-tn-guardar">Guardar cambios en «' + esc(lista.nombre) + '»</button>' : '') +
    (puedo ? '<button class="btn small" type="button" data-act="et-tn-nueva">Guardar lo elegido como lista</button>' : '') +
    (hay ? '<button class="link" type="button" data-act="et-tn-vaciar">Poner todo a 0</button>' : '') +
    (puedo && lista ? '<button class="link" type="button" data-act="et-tn-borrar" style="color:var(--crit)">Borrar la lista</button>' : '') +
    '</div>' +
    (et.nuevaLista
      ? '<form id="form-lista" class="tn-nueva" novalidate><div class="field"><label for="tn-nombre">Nombre de la lista</label><input id="tn-nombre" type="text" maxlength="40" autocomplete="off" placeholder="Área de pastas, nevera pizza…"></div><button class="btn small primary" type="submit">Guardar lista</button><button class="link" type="button" data-act="et-tn-cancelar">Cancelar</button></form>'
      : '') +
    '<p class="hint" id="tn-msg" aria-live="polite"></p>' +
    formatoHTML() +
    impresoraHTML() +
    '</div></details>'
  );
}
function vEtiquetas() {
  const t = tandaEt();
  if (t.lista && !listaDe(t.lista)) t.lista = '';
  if (et.abierta && t.items.indexOf(et.abierta) < 0) et.abierta = null;
  et.filas = filasEt();
  $('vista').innerHTML =
    '<div class="et-pant">' +
    '<div class="et-estado" id="et-estado" aria-live="polite">' + estadoImpHTML() + '</div>' +
    '<div class="et-buscar"><input id="et-q" type="search" autocomplete="off" maxlength="60" placeholder="Buscar o escribir una etiqueta" aria-label="Buscar o escribir una etiqueta" aria-controls="et-sug"><div class="et-sug" id="et-sug" role="listbox" hidden></div></div>' +
    listasHTML() +
    (et.filas.length
      ? '<ul class="et-filas">' + et.filas.map(filaEtHTML).join('') + '</ul>'
      : '<section class="card"><p class="hint">Escribe arriba el nombre para crear tu primera etiqueta.</p></section>') +
    (et.filas.length ? '<div class="et-pie"><button class="btn primary grande" type="button" id="et-imp" data-act="et-imp"></button></div>' : '') +
    ajustesEtHTML() +
    '</div>';
  pintarEt();
  estadoPuente();
}

/* ---- Formatos: elegir y crear ---- */
function formatoHTML() {
  const act = fmtActual(),
    ed = et.edFmt,
    puedo = puede(1);
  if (ed) {
    const c = ed.campos || {};
    return (
      '<div class="et-fmt" id="et-fmt"><h3>' + (ed.doc ? 'Editar formato' : 'Formato nuevo') + '</h3>' +
      '<div class="field"><label for="fm-nombre">Nombre del formato</label><input id="fm-nombre" type="text" maxlength="40" autocomplete="off" value="' + esc(ed.nombre) + '" placeholder="Solo nombre grande"></div>' +
      '<span class="lbl">Qué lleva además del nombre</span><div class="togs">' +
      Object.keys(CAMPO_TXT).map((k) => '<button type="button" class="tog' + (c[k] ? ' on' : '') + '" data-act="et-fm-campo" data-k="' + k + '" aria-pressed="' + !!c[k] + '">' + CAMPO_TXT[k] + '</button>').join('') +
      '</div><span class="lbl">Tamaño del nombre</span><div class="seg" role="radiogroup" aria-label="Tamaño del nombre">' +
      Object.keys(TIT_TXT).map((k) => '<button type="button" data-act="et-fm-tit" data-k="' + k + '" aria-pressed="' + (ed.tit === k) + '">' + TIT_TXT[k] + '</button>').join('') +
      '</div><label class="chk"><input type="checkbox" id="fm-centro"' + (ed.centro ? ' checked' : '') + '> Nombre centrado</label>' +
      '<div class="acciones"><button class="btn small primary" type="button" data-act="et-fm-guardar">Guardar formato</button><button class="link" type="button" data-act="et-fm-cancelar">Cancelar</button>' +
      (ed.doc ? '<button class="link" type="button" data-act="et-fm-borrar" style="color:var(--crit)">Borrar formato</button>' : '') +
      '</div><p class="hint" id="fm-msg" aria-live="polite"></p></div>'
    );
  }
  return (
    '<div class="et-fmt" id="et-fmt"><h3>Formato de las etiquetas nuevas</h3><div class="gruposc">' +
    formatosEt().map((f) => '<button type="button" class="chipg" data-act="et-fmt" data-id="' + esc(f.id) + '" aria-pressed="' + (f.id === act.id) + '">' + esc(f.nombre) + '</button>').join('') +
    '</div>' +
    (puedo
      ? '<div class="acciones"><button class="link" type="button" data-act="et-fm-nuevo">＋ Crear formato</button>' +
        '<button class="link" type="button" data-act="et-fm-editar">' + (act.base ? 'Copiar «' + esc(act.nombre) + '» y cambiarlo' : 'Editar «' + esc(act.nombre) + '»') + '</button></div>'
      : '') +
    '</div>'
  );
}
function pintarFmt() {
  const o = $('et-fmt');
  if (o) o.outerHTML = formatoHTML();
  pintarEt();
}

/* ======== Estado de la impresora y puente ======== */
const PU = { lista: null, leido: 0, sinTabla: false, parados: 0, error: '', codigo: '' };
const ESTADO_PU = { sin_papel: 'Sin papel', sin_impresora: 'El ordenador no encuentra la impresora', apagada: 'Impresora apagada o desconectada' };
function estadoImpHTML() {
  const pon = (clase, t) => '<span class="est ' + clase + '">' + t + '</span>';
  if (modoImp() !== 'directo') return pon('aviso', 'Impresora: se imprime desde este móvil');
  if (!enNube()) return pon('aviso', 'La impresión directa necesita conexión y usuario');
  if (PU.sinTabla) return pon('mal', 'La impresión directa no está activada. Avisa a tu encargado');
  if (!PU.lista) return pon('aviso', 'Comprobando la impresora…');
  if (!PU.lista.length) return pon('mal', 'Falta conectar el ordenador de la impresora');
  const vivo = PU.lista.filter((p) => p.segundos != null && p.segundos < 45),
    listo = vivo.find((p) => p.estado === 'lista');
  if (listo) return pon(PU.parados ? 'aviso' : 'ok', 'Lista · puente conectado' + (PU.parados ? ' · ' + PU.parados + ' en espera' : ''));
  if (vivo.length) return pon('mal', ESTADO_PU[vivo[0].estado] || 'La impresora no está lista');
  const ult = PU.lista.map((p) => p.visto).filter(Boolean).sort().pop();
  return pon('mal', 'Puente apagado' + (ult ? ' desde ' + new Date(ult).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ': aún no se ha encendido'));
}
async function estadoPuente(ya) {
  if (!enNube() || (modoImp() !== 'directo' && !et.ajustes)) return;
  if (!ya && Date.now() - PU.leido < 8000) return;
  PU.leido = Date.now();
  const [p, c] = await Promise.all([
    sb.rpc('puentes_lista', { p_rid: rid }),
    sb.from('impresiones').select('id', { count: 'exact', head: true }).eq('restaurante_id', rid).eq('estado', 'pendiente').lt('creado', new Date(Date.now() - 30000).toISOString()),
  ]);
  if (p.error) PU.sinTabla = /does not exist|schema cache|PGRST202|42883/i.test((p.error.message || '') + (p.error.code || ''));
  else {
    PU.sinTabla = false;
    const antes = JSON.stringify((PU.lista || []).map((x) => x.id));
    PU.lista = p.data || [];
    if (et.ajustes && antes !== JSON.stringify(PU.lista.map((x) => x.id)) && $('et-puentes')) $('et-puentes').innerHTML = puentesHTML();
  }
  PU.parados = c.count || 0;
  if (pant === 'etiquetas' && $('et-estado')) $('et-estado').innerHTML = estadoImpHTML();
}
setInterval(() => {
  if (typeof pant !== 'undefined' && pant === 'etiquetas' && !document.hidden) estadoPuente();
}, 10000);
function puentesHTML() {
  if (!esMaestro()) return '<p class="hint">El usuario maestro conecta el ordenador de la impresora.</p>';
  return (
    (PU.lista && PU.lista.length
      ? '<ul class="fich-lista">' + PU.lista.map((p) => '<li><span><b>' + esc(p.nombre) + '</b><small>' + (p.segundos == null ? 'Sin señal todavía' : p.segundos < 45 ? 'Conectado' : 'Última señal ' + new Date(p.visto).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) + '</small></span><button class="btn small danger" type="button" data-act="et-pu-quitar" data-id="' + esc(p.id) + '">Quitar</button></li>').join('') + '</ul>'
      : '') +
    (PU.codigo
      ? '<ol class="et-pasos"><li>En el ordenador con Windows que está junto a la impresora, <a href="puente-etiquetas.zip" download>descarga el programa</a> y descomprímelo.</li><li>Haz doble clic en <b>instalar.cmd</b>.</li><li>Pega este código cuando lo pida:</li></ol><textarea class="et-codigo" readonly rows="4" aria-label="Código de conexión">' + esc(PU.codigo) + '</textarea><button class="btn small primary" type="button" data-act="et-pu-copiar">Copiar código</button><p class="hint">El código solo se enseña ahora. No lo compartas.</p>'
      : '<button class="btn small primary" type="button" data-act="et-pu-nuevo">Conectar un ordenador</button>')
  );
}
/* Cómo se imprime en este dispositivo */
function impresoraHTML() {
  const m = modoImp();
  return (
    '<div class="et-impr"><h3>Impresora' + (modoAqui() ? ' (solo en este teléfono)' : '') + '</h3>' +
    '<div class="seg" role="radiogroup" aria-label="Cómo imprimir"><button type="button" data-act="et-modo" data-m="movil" aria-pressed="' + (m === 'movil') + '">Desde el móvil</button><button type="button" data-act="et-modo" data-m="directo" aria-pressed="' + (m === 'directo') + '">Directo (un toque)</button></div>' +
    '<p class="hint">' + (puede(2) ? 'Lo que elijas vale para <b>todo el restaurante</b>.' : 'El modo del restaurante lo pone quien lo gestiona. Si lo cambias, solo afecta a este teléfono.') + '</p>' +
    (modoAqui() ? '<button class="link" type="button" data-act="et-modo" data-m="">Usar el modo del restaurante</button>' : '') +
    (m === 'movil'
      ? '<details><summary>Cómo configurar este móvil</summary>' +
        (esIOS()
          ? '<ol class="et-pasos"><li>Toca <b>Imprimir</b>: se abre el menú Compartir con la etiqueta en PDF. Elige <b>Imprimir</b>.</li><li>En <b>Impresora</b>, elige la <b>TD-4455DNWB</b> (móvil e impresora en el mismo Wi-Fi).</li><li>En <b>Tamaño del papel</b>, elige <b>51 × 26 mm</b> y escala 100 %.</li></ol>'
          : '<ol class="et-pasos"><li>Ajustes › Conexiones › Más ajustes › Impresión. Si no aparece la Brother, instala «Brother Print Service Plugin» y actívalo.</li><li>Al imprimir, elige la <b>TD-4455DNWB</b>, <b>51 × 26 mm</b>, escala 100 % y sin márgenes.</li></ol>') +
        '<p class="hint">¿No aparece 51 × 26 mm? Dalo de alta en la impresora con la «Printer Setting Tool» de Brother.</p></details>'
      : '<p class="hint">Un ordenador junto a la impresora recibe las etiquetas de cualquier móvil y las imprime solo.</p><div class="col" id="et-puentes">' + puentesHTML() + '</div>') +
    '</div>'
  );
}

/* Una entrada por etiqueta distinta (con sus copias) → una hoja por copia */
const totalCopias = (ds) => ds.reduce((a, d) => a + d.copias, 0);
/* Imprime desde el móvil: una hoja por etiqueta, al tamaño del rollo */
function imprimirMovil(ds) {
  ds = Array.isArray(ds) ? ds : [ds];
  let z = $('zona-imp');
  if (!z) {
    z = document.createElement('div');
    z.id = 'zona-imp';
    document.body.appendChild(z);
  }
  z.innerHTML = ds.map((d) => { const h = etiquetaHTML(d); return Array.from({ length: d.copias }, () => h).join(''); }).join('');
  let st = $('et-page');
  if (!st) {
    st = document.createElement('style');
    st.id = 'et-page';
    document.head.appendChild(st);
  }
  st.textContent = '@page{size:' + ET_W + 'mm ' + ET_H + 'mm;margin:0}';
  document.body.classList.add('imp-et');
  /* En Android e iPhone el aviso de «impresión terminada» llega antes de que el móvil prepare
     la hoja: si se limpiaba ahí, se imprimía la app entera. Ahora la etiqueta se queda preparada
     hasta que vuelves a tocar la app. */
  const t0 = Date.now(),
    fin = (e) => {
      if (e && Date.now() - t0 < 1500) return;
      document.body.classList.remove('imp-et');
      if (st.isConnected) st.remove();
      z.innerHTML = '';
      document.removeEventListener('pointerdown', fin, true);
      document.removeEventListener('keydown', fin, true);
    };
  setTimeout(() => {
    document.addEventListener('pointerdown', fin, true);
    document.addEventListener('keydown', fin, true);
    try {
      window.print();
    } catch (e) {
      fin();
      toast('Este navegador no deja imprimir. Usa «PDF de la etiqueta».');
    }
  }, 80);
}
/* PDF del tamaño exacto del rollo (51 × 26 mm), una página por copia: para imprimir desde
   cualquier app del móvil (Compartir › Imprimir, Brother iPrint&Label…) o guardarlo */
async function pdfEtiqueta(ds, titulo) {
  ds = Array.isArray(ds) ? ds : [ds];
  const cvs = [];
  ds.forEach((d) => {
    const cv = lienzoEt(d),
      j = jpgDe(cv);
    j.mm = cv.mm;
    for (let k = 0; k < d.copias; k++) cvs.push(j);
  });
  titulo = titulo || (ds.length === 1 ? ds[0].nombre : 'tanda de etiquetas');
  const blob = pdfDe(cvs),
    nombre = 'etiqueta-' + (norm(titulo).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'etiqueta') + '.pdf';
  const f = new File([blob], nombre, { type: 'application/pdf' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [f] })) {
      await navigator.share({ files: [f], title: titulo });
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  const u = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = u;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
/* Para el puente: los datos ya escritos y el formato (qué campos y lo grande del nombre) */
function datosPuente(d) {
  const f = d.f || fmtActual(),
    c = f.campos || {};
  return {
    nombre: d.nombre || 'Sin nombre',
    elab: c.elab ? fEt(d.elab) : '',
    cad: c.cad ? fEt(d.cad) : '',
    alergenos: c.alg ? (d.alg.length ? 'ALÉRGENOS: ' + algTxt(d.alg).toUpperCase() : 'SIN ALÉRGENOS') : '',
    conserva: c.cons ? d.conserva : '',
    nota: c.nota ? d.nota : '',
    lote: c.lote ? d.lote : '',
    resp: c.resp ? (d.resp || '').toUpperCase().slice(0, 14) : '',
    copias: d.copias,
    formato: { tit: f.tit, centro: !!f.centro, campos: Object.assign({}, c) },
    /* La etiqueta ya dibujada: el puente la imprime tal cual se ve */
    png: lienzoEt(d, f).toDataURL('image/png'),
  };
}
/* Imprime directo: deja los trabajos en la cola y el puente los manda a la impresora */
async function imprimirDirecto(ds) {
  ds = Array.isArray(ds) ? ds : [ds];
  if (!enNube()) return toast('El modo directo necesita la versión con usuarios (conectada a internet).');
  const filas = ds.map((d) => ({ restaurante_id: rid, datos: datosPuente(d), creado_por: miId })),
    total = totalCopias(ds);
  const r = await sb.from('impresiones').insert(filas);
  if (r.error) {
    toast(/relation|does not exist|schema cache/i.test(r.error.message || '') ? 'La impresión directa no está activada. Avisa a tu encargado.' : errTxt(r.error));
    return;
  }
  toast(total > 1 ? 'Enviadas ' + total + ' etiquetas a la impresora…' : 'Enviada a la impresora…');
  const mira = async (intento) => {
    const q = await sb.from('impresiones').select('id,estado,error').eq('creado_por', miId).order('id', { ascending: false }).limit(filas.length);
    const l = q.data || [],
      mal = l.find((x) => x.estado === 'error');
    if (mal) toast('La impresora dio un error: ' + (mal.error || 'revisa el papel y la tapa') + '.');
    else if (l.length && l.every((x) => x.estado === 'impresa')) toast('✓ ' + (total > 1 ? total + ' etiquetas impresas.' : 'Etiqueta impresa.'));
    else if (intento < 2 + Math.ceil(total / 20)) setTimeout(() => mira(intento + 1), 4000);
    else toast('Las etiquetas esperan en la cola: el puente de impresión no responde o va despacio. ¿Está encendido?');
  };
  setTimeout(() => mira(0), 2500);
}
/* Imprime una lista de etiquetas por la vía que toque en este dispositivo */
function imprimirVarias(ds, titulo) {
  if (!ds.length) return toast('No hay nada que imprimir: todas las cantidades están a 0.');
  const total = totalCopias(ds);
  if (total > 300) return toast('Son ' + total + ' etiquetas: como mucho 300 de una vez. Divide la tanda.');
  mem('bbc.impVisto', '1');
  if (modoImp() === 'directo') imprimirDirecto(ds);
  /* iPhone y iPad no respetan el tamaño de página de una web al imprimir (sacan A4 con cabecera y pie):
     ahí se imprime el PDF de 51 × 26 mm desde el menú Compartir › Imprimir, que sí sale a su tamaño */
  else if (esIOS()) pdfEtiqueta(ds, titulo);
  else imprimirMovil(ds);
}
function imprimirTanda() {
  const t = tandaEt(),
    l = t.lista ? listaDe(t.lista) : null,
    ds = piezasTanda();
  if (!ds.length) return toast(totalTanda() ? 'Escribe el nombre de la etiqueta.' : 'Elige cuántas con ＋.');
  apuntaUso(t.items);
  imprimirVarias(ds, l ? l.nombre : ds.length === 1 ? ds[0].nombre : 'tanda de etiquetas');
}
/* Para exportar en PNG/PDF: la misma etiqueta dibujada a 16 puntos por mm (el doble de la impresora) */
function lienzoEt(d, f) {
  f = f || d.f || fmtActual();
  const K = 16,
    W = ET_W * K,
    H = ET_H * K,
    cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  cv.mm = [ET_W, ET_H];
  const g = cv.getContext('2d'),
    M = 1.6 * K,
    c = f.campos || {};
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#000';
  g.textBaseline = 'top';
  const px = (pt) => pt * MM * K,
    F = (pt, w) => (w || 700) + ' ' + px(pt) + 'px Arial,Helvetica,sans-serif';
  const pz = piezasEt(d, f),
    soloNombre = !pz.alto,
    libre = ALTO_LIBRE - pz.alto - (pz.alto ? 0.6 : 0),
    t = tituloEt(d.nombre || 'Sin nombre', f, libre);
  /* Nombre: arriba, o centrado en su hueco si el formato lo pide o si va solo */
  g.font = F(t.pt, 800);
  const lh = px(t.pt) * 1.08,
    hT = t.lineas.length * lh;
  let y = 1.2 * K + (f.centro || soloNombre ? Math.max(0, (libre * K - hT) / 2) : 0);
  t.lineas.forEach((l) => {
    const w = g.measureText(l).width;
    g.fillText(l, f.centro ? (W - w) / 2 : M, y + px(t.pt) * 0.04);
    y += lh;
  });
  /* Lo de abajo se coloca desde el pie hacia arriba */
  let yb = H - 1.0 * K - pz.alto * K;
  if (pz.fila) {
    if (c.elab) {
      g.font = F(7, 400);
      g.fillText('ELAB', M, yb + 0.9 * K);
      const xE = M + g.measureText('ELAB ').width;
      g.font = F(8.5, 700);
      g.fillText(fEt(d.elab), xE, yb + 0.6 * K);
    }
    if (c.cad) {
      const tc = 'CAD ' + fEt(d.cad);
      g.font = F(9, 800);
      const wc = g.measureText(tc).width,
        bw = wc + 2 * K,
        xc = !c.elab && f.centro ? (W - bw) / 2 : W - M - bw;
      g.lineWidth = 0.5 * K;
      g.strokeRect(xc, yb + 0.1 * K, bw, 4.4 * K);
      g.fillText(tc, xc + K, yb + 0.6 * K);
    }
    yb += 4.9 * K;
  }
  if (pz.alg) {
    g.font = F(6.5, 700);
    const l = partir(g, pz.alg, W - 2 * M);
    if (l.length > 2) {
      l.length = 2;
      l[1] = l[1].replace(/\s*\S*$/, '') + '…';
    }
    l.forEach((x) => {
      g.fillText(x, M, yb + 0.2 * K);
      yb += 2.5 * K;
    });
  }
  if (pz.pie) {
    g.font = F(6, 400);
    const wd = pz.der ? g.measureText(pz.der).width : 0;
    let iz = pz.izq;
    while (iz && g.measureText(iz).width > W - 2 * M - wd - K) iz = iz.slice(0, -2) + '…';
    if (iz) g.fillText(iz, M, yb + 0.5 * K);
    if (pz.der) g.fillText(pz.der, W - M - wd, yb + 0.5 * K);
  }
  return cv;
}
