/* ---- Dictado (inventario y mermas) ---- */
const NUMW = {
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  quince: 15,
  veinte: 20,
  medio: 0.5,
  media: 0.5,
};
const RU = '(kilogramos?|kilos?|kgs?|gramos?|grs?|g|mililitros?|ml|litros?|lts?|l|unidades|unidad|uds?)';
const claseU = (u) => {
  if (!u) return '';
  if (/^(kilo|kg)/.test(u)) return 'kg';
  if (/^(gr|g$)/.test(u)) return 'g';
  if (/^(mili|ml)/.test(u)) return 'ml';
  if (/^(li|lt|l$)/.test(u)) return 'l';
  return 'ud';
};
const sinArticulos = (t) => t.replace(/\b(de|del|la|el|los|las)\b/g, ' ').replace(/\s+/g, ' ').trim();
/* mapa (opcional): nombres donde buscar, cuando no son solo los productos */
const raiz = (w) => w.replace(/y\b/g, 'i').replace(/(es|s)$/, '');
const mismaPal = (a, b) => {
  a = raiz(a);
  b = raiz(b);
  if (a === b) return true;
  const c = a.length < b.length ? a : b,
    l = a.length < b.length ? b : a;
  let k = 0;
  while (k < c.length && c[k] === l[k]) k++;
  return (c.length >= 4 && k === c.length) || k >= 6;
};
function buscarProd(n, mapa) {
  if (!n) return null;
  let ex = mapa ? mapa.get(n) : prodPorNombre(n);
  /* «masa pizza» es «masa de pizza»: en lo dictado ya se han quitado los artículos */
  if (!ex && mapa) mapa.forEach((p, pn) => { if (!ex && sinArticulos(pn) === sinArticulos(n)) ex = p; });
  if (ex) return ex;
  const tk = sinArticulos(n).split(' ').filter((x) => x.length > 1);
  let mejor = null,
    pm = 0;
  (mapa || idx().pn).forEach((p, pn) => {
    let s = 0;
    const pt = sinArticulos(pn).split(' ').filter((x) => x.length > 1);
    if (!pt.length || !tk.length) return;
    if (pn.indexOf(n) >= 0 || n.indexOf(pn) >= 0) s = 0.9 - Math.abs(pn.length - n.length) / 200;
    else {
      const c = tk.filter((x) => pt.some((y) => mismaPal(x, y))).length,
        d = pt.filter((y) => tk.some((x) => mismaPal(x, y))).length;
      /* todas las palabras de uno están en el otro (cuña parmesano = parmesano cuña / parmesano) */
      s = c === tk.length || d === pt.length ? 0.6 + (c + d) / (tk.length + pt.length) / 10 : c / Math.max(tk.length, pt.length);
    }
    if (s > pm) {
      pm = s;
      mejor = p;
    }
  });
  return pm >= 0.5 ? mejor : null;
}
function leerDictado(t, mapa) {
  const ok = [],
    no = [],
    filas = [],
    txt = String(t),
    /* si la lista ya viene en gramos (alguna línea con «g» o números grandes sin unidad), los números sueltos también */
    enG = /\d\s*(g|gr|grs|gramos?|ml)\b/i.test(txt) || (txt.match(/(^|\n)\s*\d{3,}\s+[a-zñ]/gi) || []).length >= 2;
  txt
    .split(/[\n;]+|,(?!\d)|\.(?!\d)/)
    .forEach((ch) => {
      const s = ch.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
      if (!s) return;
      let cant = 0,
        u = '',
        resto = s;
      const m = s.match(new RegExp('(\\d+(?:[.,]\\d+)?)\\s*' + RU + '?(?![a-z])'));
      if (m) {
        cant = parse(m[1]);
        u = claseU(m[2]);
        resto = s.replace(m[0], ' ');
      } else {
        const w = s.match(
          new RegExp(
            '(?:^|\\s)(un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|medio|media)\\s+' +
              RU +
              '(?![a-z])',
          ),
        );
        if (w) {
          cant = NUMW[w[1]];
          u = claseU(w[2]);
          resto = s.replace(w[0], ' ');
        }
      }
      const nombre = norm(resto.replace(/\b(de|del|la|el|los|las)\b/g, ' ')),
        p = buscarProd(nombre, mapa);
      /* número suelto: 640 → gramos; 2,5 → kilos (nadie escribe «800 kilos de salsa») */
      let inf = false;
      if (!u && cant > 0 && !(p && p.unidad === 'ud')) {
        inf = true;
        u = cant >= 20 || (enG && cant >= 10) ? 'g' : 'kg';
      }
      if (cant > 0 && nombre) filas.push({ txt: ch.trim(), nombre: nombre, cant: cant, u: u || (p ? p.unidad : 'kg'), p: p, inf: inf });
      if (!p || !(cant > 0)) {
        no.push(ch.trim());
        return;
      }
      if ((u === 'g' || u === 'ml') && p.unidad !== 'ud') cant = cant / 1000;
      ok.push({ p: p, cant: cant });
    });
  return { ok: ok, no: no, filas: filas };
}
const dictadoHTML = (id, act, txt) =>
  '<details><summary>Dictar por voz</summary><div class="col"><p class="hint">Toca el recuadro y pulsa el micrófono del teclado. Di producto y cantidad, separados por comas. ' +
  txt +
  '</p>' +
  '<textarea id="' +
  id +
  '" rows="2" aria-label="Dictado" placeholder="harina 25 kilos, mozzarella 8 kilos, aceite 10 litros"></textarea><div class="acciones"><button class="btn primary small" type="button" data-act="' +
  act +
  '">Sumar</button></div><div id="' +
  id +
  '-msg" aria-live="polite"></div></div></details>';
function msgDictado(id, r) {
  $(id + '-msg').innerHTML =
    (r.ok.length
      ? '<p class="msg">Sumado: ' +
        r.ok.map((x) => esc(x.p.nombre) + ' ' + fNum(x.cant, 3) + ' ' + UDI[x.p.unidad]).join(', ') +
        '.</p>'
      : '') +
    (r.no.length
      ? '<p class="msg" style="margin-top:6px;background:var(--warn-bg);color:var(--warn)">No reconocí: ' +
        r.no.map(esc).join(' · ') +
        '. Comprueba que el producto está en Precios' + (id === 'inv-dictado' ? ' (o la elaboración en Carta), que es de esta zona' : '') + ' y que dijiste la cantidad.</p>'
      : '') +
    (!r.ok.length && !r.no.length
      ? '<p class="msg">Escribe o dicta algo primero, por ejemplo: harina 25 kilos.</p>'
      : '');
  $(id).value = r.no.join(', ');
}

/* ---- Revisión antes de sumar al inventario: cantidad, unidad y producto editables ---- */
const RV_U = ['g', 'kg', 'ml', 'l', 'ud'];
function revisionInv(r, mapa) {
  if (!r.filas.length) return false;
  window._rvMapa = mapa;
  $('inv-dictado-msg').innerHTML =
    '<div class="rv"><p class="hint">Revisa antes de sumar: cambia la cantidad o la unidad (g, kg…) y elige el producto si no lo reconocí. Las filas sin producto se saltan.</p>' +
    '<datalist id="rv-dl">' + Array.from(mapa.values()).map((p) => '<option value="' + esc(p.nombre) + '">').join('') + '</datalist>' +
    r.filas.map((f, i) =>
      '<div class="rv-f" style="display:grid;grid-template-columns:70px 64px 1fr;gap:6px;margin:6px 0;' + (f.p ? '' : 'outline:2px solid var(--warn);border-radius:8px;') + '">' +
      '<input class="rv-c" inputmode="decimal" aria-label="Cantidad" value="' + esc(show(f.cant)) + '">' +
      '<select class="rv-u" aria-label="Unidad">' + RV_U.map((u) => '<option' + (u === f.u ? ' selected' : '') + '>' + u + '</option>').join('') + '</select>' +
      '<input class="rv-p" list="rv-dl" aria-label="Producto" placeholder="Buscar producto o elaboración" value="' + esc(f.p ? f.p.nombre : '') + '">' +
      '<small class="hint" style="grid-column:1/-1">«' + esc(f.txt) + '»' + (f.inf ? ' · unidad supuesta' : '') + '</small></div>').join('') +
    '<div class="acciones"><button class="btn primary small" type="button" data-act="sumar-inv-ok">Sumar al inventario</button></div></div>';
  return true;
}
function leerRevision() {
  const ok = [], no = [];
  document.querySelectorAll('#inv-dictado-msg .rv-f').forEach((d) => {
    const nom = d.querySelector('.rv-p').value.trim(),
      p = nom ? buscarProd(norm(nom), window._rvMapa) : null;
    let c = parse(d.querySelector('.rv-c').value);
    const u = d.querySelector('.rv-u').value;
    if (!p || !(c > 0)) return no.push(nom || d.querySelector('small').textContent);
    if ((u === 'g' || u === 'ml') && p.unidad !== 'ud') c = c / 1000;
    ok.push({ p: p, cant: c });
  });
  return { ok: ok, no: no };
}
