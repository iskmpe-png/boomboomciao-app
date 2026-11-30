/* ---- Etiquetas: lo que pasa al tocar y al escribir ---- */
V.addEventListener('input', (e) => {
  if (pant !== 'etiquetas') return;
  const t = e.target,
    i = et.abierta;
  if (t.id === 'et-q') pintarSug(t.value);
  else if (t.dataset.etn !== undefined) {
    const l = lineaEt(+t.dataset.etn);
    if (!l) return;
    l.n = Math.min(50, Math.max(0, Math.round(parse(t.value)) || 0));
    guardaTanda();
    t.closest('.et-fila').classList.toggle('con', !!l.n);
    pintarBoton();
  } else if (t.dataset.ef && t.dataset.ef !== 'f' && i) {
    i.ed = i.ed || {};
    i.ed[t.dataset.ef] = t.dataset.ef === 'dias' ? Math.max(0, Math.round(parse(t.value)) || 0) : t.value;
    guardaTanda();
    pintarEt();
  } else if (t.id === 'et-resp') {
    et.resp = t.value;
    mem('bbc.resp', et.resp);
    pintarEt();
  } else if (t.id === 'fm-nombre' && et.edFmt) {
    et.edFmt.nombre = t.value;
    pintarEt();
  }
});
V.addEventListener('change', (e) => {
  if (pant !== 'etiquetas') return;
  const t = e.target;
  if (t.dataset.etn !== undefined) {
    const l = lineaEt(+t.dataset.etn);
    if (l) t.value = l.n;
  } else if (t.dataset.ef === 'f' && et.abierta) {
    et.abierta.f = t.value;
    guardaTanda();
    pintarEt();
  } else if (t.id === 'et-fecha' && t.value) {
    et.fecha = t.value;
    vEtiquetas();
  } else if (t.id === 'fm-centro' && et.edFmt) {
    et.edFmt.centro = t.checked;
    pintarEt();
  }
});
/* Recuerda qué desplegables estaban abiertos al volver a pintar */
V.addEventListener(
  'toggle',
  (e) => {
    if (pant !== 'etiquetas') return;
    if (e.target.id === 'et-ajustes') {
      et.ajustes = e.target.open;
      if (e.target.open) estadoPuente(true);
    } else if (e.target.classList.contains('et-mas')) et.mas = e.target.open;
  },
  true,
);
function ponEnTanda(ref, nombre) {
  const t = tandaEt();
  let i = ref === 'nueva' ? null : t.items.find((x) => x.ref === ref && !(x.ed && x.ed.nombre));
  if (!i) {
    i = { ref: ref, ed: ref === 'nueva' ? { nombre: nombre } : {}, n: 0, f: fmtActual().id };
    t.items.unshift(i);
  }
  i.n = Math.max(1, i.n);
  guardaTanda();
  return i;
}
V.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act^="et-"]');
  if (!b || pant !== 'etiquetas') return;
  const a = b.dataset.act,
    t = tandaEt(),
    i = et.abierta,
    msg = (x) => {
      if ($('tn-msg')) $('tn-msg').textContent = x;
    };
  if (a === 'et-imp') return imprimirTanda();
  if (a === 'et-sug') {
    const nombre = ($('et-q').value || '').trim(),
      l = ponEnTanda(b.dataset.ref, nombre);
    et.abierta = b.dataset.ref === 'nueva' ? l : null;
    vEtiquetas();
    if (b.dataset.ref !== 'nueva') toast('Añadida: ' + (datosDe(l.ref, l.ed, 1) || {}).nombre + '.');
  } else if (a === 'et-mas' || a === 'et-menos') {
    const l = lineaEt(+b.dataset.k);
    if (!l) return;
    l.n = Math.min(50, Math.max(0, l.n + (a === 'et-mas' ? 1 : -1)));
    guardaTanda();
    const fila = b.closest('.et-fila');
    fila.querySelector('.et-n').value = l.n;
    fila.classList.toggle('con', !!l.n);
    pintarBoton();
  } else if (a === 'et-abrir') {
    const l = lineaEt(+b.dataset.k);
    et.abierta = et.abierta === l ? null : l;
    vEtiquetas();
  } else if (a === 'et-listo') {
    if (i && !i.n) i.n = 1;
    guardaTanda();
    et.abierta = null;
    vEtiquetas();
  } else if (a === 'et-quitar' && i) {
    t.items.splice(t.items.indexOf(i), 1);
    if (!t.items.length) t.lista = '';
    et.abierta = null;
    guardaTanda();
    vEtiquetas();
  } else if (a === 'et-pdf') {
    const d = datosEt();
    if (!d) return;
    if (!d.nombre.trim()) return toast('Escribe el nombre de la etiqueta.');
    d.copias = Math.max(1, i.n);
    pdfEtiqueta(d);
  } else if (a === 'et-alg' && i) {
    const d = datosEt(),
      l = d.alg.slice(),
      k = l.indexOf(b.dataset.a);
    if (k >= 0) l.splice(k, 1);
    else l.push(b.dataset.a);
    i.ed = i.ed || {};
    i.ed.alg = l;
    guardaTanda();
    b.setAttribute('aria-pressed', String(k < 0));
    b.classList.toggle('on', k < 0);
    pintarEt();
  } else if (a === 'et-deshacer' && i) {
    i.ed = {};
    guardaTanda();
    vEtiquetas();
  } else if (a === 'et-guardar' && i) {
    if (!puede(1)) return;
    const d = datosEt();
    if (!d.nombre.trim()) {
      $('et-msg').textContent = 'Escribe el nombre de la etiqueta.';
      return;
    }
    const campos = { tipo: '', nombre: d.nombre.trim(), dias: d.dias || 1, alergenos: d.alg, conserva: d.conserva, nota: d.nota };
    if (d.e) {
      Object.assign(d.e, nEtiqueta(Object.assign({ id: d.e.id, area: d.e.area }, campos)));
      guardar('etiquetas', d.e, true);
      toast('Etiqueta guardada.');
    } else {
      const n = nEtiqueta(Object.assign({ id: nuevoId('etiquetas'), area: areaNueva() }, campos));
      S.etiquetas.push(n);
      guardar('etiquetas', n, true);
      /* Si viene de una ficha y es encargado, los días de vida también se guardan en la ficha */
      if (d.p && puede(2) && i.ed && i.ed.dias > 0 && i.ed.dias !== d.p.caducidad && puedeArea(d.p)) {
        d.p.caducidad = i.ed.dias;
        guardar('platos', d.p);
      }
      i.ref = 'e:' + n.id;
      toast('Guardada: saldrá entre las de siempre.');
    }
    i.ed = {};
    guardaTanda();
    vEtiquetas();
  } else if (a === 'et-borrar') {
    const d = datosEt();
    if (!d || !d.e || !confirmar(b, '¿Borrar la etiqueta?')) return;
    borrar('etiquetas', d.e.id);
    t.items.splice(t.items.indexOf(i), 1);
    et.abierta = null;
    guardaTanda();
    vEtiquetas();
  } else if (a === 'et-modo') {
    if (puede(2) && b.dataset.m) {
      mem('bbc.impAqui', '');
      S.ajustes.impMod = b.dataset.m;
      guardar('ajustes', S.ajustes, true);
      toast('Modo de impresión cambiado para todo el restaurante.');
    } else mem('bbc.impAqui', b.dataset.m);
    PU.leido = 0;
    vEtiquetas();
  } else if (a === 'et-pu-nuevo') {
    b.disabled = true;
    const r = await sb.rpc('puente_crear', { p_rid: rid, p_nombre: 'Ordenador de la impresora' });
    if (r.error) {
      b.disabled = false;
      return toast(errTxt(r.error));
    }
    PU.codigo = btoa(JSON.stringify({ u: (window.BBC_SUPABASE || {}).url, k: (window.BBC_SUPABASE || {}).key, c: r.data }));
    await estadoPuente(true);
    if ($('et-puentes')) $('et-puentes').innerHTML = puentesHTML();
  } else if (a === 'et-pu-copiar') {
    navigator.clipboard.writeText(PU.codigo).then(
      () => toast('Código copiado.'),
      () => toast('Mantén pulsado el código para copiarlo.'),
    );
  } else if (a === 'et-pu-quitar') {
    if (!confirmar(b, '¿Desconectar este ordenador?')) return;
    const r = await sb.rpc('puente_quitar', { p_id: b.dataset.id });
    if (r.error) return toast(errTxt(r.error));
    PU.codigo = '';
    PU.lista = null;
    await estadoPuente(true);
    if ($('et-puentes')) $('et-puentes').innerHTML = puentesHTML();
  } else if (a === 'et-lista') {
    const l = b.dataset.id ? listaDe(b.dataset.id) : null;
    if (l) cargarLista(l);
    else {
      et.tanda = { lista: '', items: [] };
      guardaTanda();
    }
    et.abierta = null;
    et.nuevaLista = false;
    vEtiquetas();
  } else if (a === 'et-tn-vaciar') {
    t.items.forEach((x) => (x.n = 0));
    if (!t.lista) t.items.length = 0;
    et.abierta = null;
    guardaTanda();
    vEtiquetas();
  } else if (a === 'et-tn-nueva') {
    if (!puede(1)) return;
    if (!t.items.some((x) => x.n > 0)) return msg('Primero elige con ＋ las etiquetas que van en la lista.');
    et.nuevaLista = true;
    et.ajustes = true;
    vEtiquetas();
    if ($('tn-nombre')) $('tn-nombre').focus();
  } else if (a === 'et-tn-cancelar') {
    et.nuevaLista = false;
    vEtiquetas();
  } else if (a === 'et-tn-guardar') {
    const l = t.lista ? listaDe(t.lista) : null;
    if (!l || !puede(1)) return;
    Object.assign(l, nEtiqueta(Object.assign({}, l, { items: itemsLista(t) })));
    guardar('etiquetas', l, true);
    toast('Lista «' + l.nombre + '» guardada.');
  } else if (a === 'et-tn-borrar') {
    const l = t.lista ? listaDe(t.lista) : null;
    if (!l || !puede(1) || !confirmar(b, '¿Borrar la lista «' + l.nombre + '»?')) return;
    borrar('etiquetas', l.id);
    et.tanda = { lista: '', items: [] };
    guardaTanda();
    vEtiquetas();
  } else if (a === 'et-fmt') {
    et.fmt = b.dataset.id;
    mem('bbc.etFmt', et.fmt);
    pintarFmt();
  } else if (a === 'et-fm-nuevo') {
    et.edFmt = { nombre: '', campos: { cad: true }, tit: 'xl', centro: true };
    pintarFmt();
    if ($('fm-nombre')) $('fm-nombre').focus();
  } else if (a === 'et-fm-editar') {
    const f = fmtActual();
    et.edFmt = { nombre: f.base ? f.nombre + ' (mía)' : f.nombre, campos: Object.assign({}, f.campos), tit: f.tit, centro: !!f.centro, doc: f.base ? null : f.doc };
    pintarFmt();
  } else if (a === 'et-fm-cancelar') {
    et.edFmt = null;
    pintarFmt();
  } else if (a === 'et-fm-campo') {
    const c = (et.edFmt.campos = Object.assign({}, et.edFmt.campos));
    c[b.dataset.k] = !c[b.dataset.k];
    b.setAttribute('aria-pressed', String(c[b.dataset.k]));
    b.classList.toggle('on', c[b.dataset.k]);
    pintarEt();
  } else if (a === 'et-fm-tit') {
    et.edFmt.tit = b.dataset.k;
    document.querySelectorAll('[data-act="et-fm-tit"]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    pintarEt();
  } else if (a === 'et-fm-guardar') {
    if (!puede(1)) return;
    const ed = et.edFmt,
      nom = (ed.nombre || '').trim();
    if (!nom) {
      $('fm-msg').textContent = 'Ponle un nombre al formato (por ejemplo «Solo nombre»).';
      $('fm-nombre').focus();
      return;
    }
    const campos = { tipo: 'formato', nombre: nom, campos: ed.campos, tit: ed.tit, centro: ed.centro };
    let id;
    if (ed.doc) {
      Object.assign(ed.doc, nEtiqueta(Object.assign({ id: ed.doc.id, area: ed.doc.area }, campos)));
      guardar('etiquetas', ed.doc, true);
      id = ed.doc.id;
    } else {
      const n = nEtiqueta(Object.assign({ id: nuevoId('etiquetas'), area: '' }, campos));
      S.etiquetas.push(n);
      guardar('etiquetas', n, true);
      id = n.id;
    }
    et.fmt = 'e:' + id;
    mem('bbc.etFmt', et.fmt);
    et.edFmt = null;
    vEtiquetas();
    toast('Formato «' + nom + '» guardado.');
  } else if (a === 'et-fm-borrar') {
    const doc = et.edFmt && et.edFmt.doc;
    if (!doc || !confirmar(b, '¿Borrar el formato «' + doc.nombre + '»?')) return;
    borrar('etiquetas', doc.id);
    et.fmt = 'std';
    mem('bbc.etFmt', 'std');
    et.edFmt = null;
    vEtiquetas();
  }
});
/* Lo que se guarda de la tanda en una lista: qué etiqueta y cuántas copias */
const itemsLista = (t) =>
  t.items.filter((i) => datosDe(i.ref, i.ed, 1)).map((i) => {
    const o = { ref: i.ref, n: i.n, f: i.f },
      ed = edEt(i.ed);
    /* Todo lo que se cambió a mano (nombre, días, alérgenos…) se guarda en la lista */
    if (ed) o.ed = ed;
    return o;
  });
V.addEventListener('submit', (e) => {
  if (e.target.id !== 'form-lista') return;
  e.preventDefault();
  const nom = ($('tn-nombre').value || '').trim(),
    t = tandaEt();
  if (!nom) {
    $('tn-msg').textContent = 'Ponle nombre a la lista (por ejemplo «Área de pastas»).';
    $('tn-nombre').focus();
    return;
  }
  if (!puede(1)) return;
  const conCopias = { items: t.items.filter((i) => i.n > 0) },
    f = conCopias.items.every((i) => i.f === conCopias.items[0].f) ? conCopias.items[0].f : 'std';
  const l = nEtiqueta({ id: nuevoId('etiquetas'), area: areaNueva(), tipo: 'lista', nombre: nom, items: itemsLista(conCopias), formato: f });
  S.etiquetas.push(l);
  guardar('etiquetas', l, true);
  cargarLista(l);
  et.abierta = null;
  et.nuevaLista = false;
  vEtiquetas();
  toast('Lista «' + nom + '» guardada. La tienes arriba para la próxima vez.');
});

/* Las sugerencias se cierran al tocar fuera o con Escape; con Intro se coge la primera */
document.addEventListener('pointerdown', (e) => {
  const o = $('et-sug');
  if (o && !o.hidden && !e.target.closest('#et-sug,#et-q')) o.hidden = true;
});
V.addEventListener('keydown', (e) => {
  if (e.target.id !== 'et-q' || !$('et-sug')) return;
  if (e.key === 'Escape') $('et-sug').hidden = true;
  else if (e.key === 'Enter') {
    e.preventDefault();
    const b = $('et-sug').querySelector('button');
    if (b) b.click();
  }
});
