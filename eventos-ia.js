/* ---- Eventos de lo nuevo ---- */
function nuevoInput2(e) {
  const t = e.target;
  if (t.dataset.scg && escaneo) {
    escaneo[t.dataset.scg] = t.dataset.scg === 'importe' ? parse(t.value) : t.value;
    if (t.dataset.scg === 'proveedor' && !escaneo.area && $('sc-zona')) $('sc-zona').value = zonaCompra(escaneo.proveedor);
    /* Con otro proveedor cambia lo aprendido de cada línea */
    if (t.dataset.scg === 'proveedor') {
      const memo = memoriaAlbaranes();
      escaneo.lineas.forEach((l) => {
        const m = memo.get(claveLinea(escaneo.proveedor, l.desc));
        l.vetos = m ? m.no : {};
        proponer(l, escaneo.proveedor);
      });
    }
    /* Al cambiar de zona cambian las unidades que se ofrecen */
    if (t.dataset.scg === 'area') {
      vCompras();
      return true;
    }
    if (t.dataset.scg === 'proveedor')
      escaneo.lineas.forEach((l, k) => {
        const n = q($('vista'), '.sc-l[data-k="' + k + '"] [data-out="n"]');
        if (n) n.innerHTML = notaLinea(l);
      });
    if (t.dataset.scg === 'proveedor' || t.dataset.scg === 'fecha') pintaScExtra();
    return true;
  }
  if (t.dataset.sl && escaneo) {
    const f = t.closest('.sc-l'),
      l = escaneo.lineas[+f.dataset.k];
    if (!l) return true;
    const c = t.dataset.sl;
    if (c === 'nombre') {
      l.nombre = t.value;
      enlazarLinea(l, prodPorNombre(t.value));
    } else if (c === 'unidad' && (t.value === 'caja' || l.caja)) {
      /* Pasar a «por cajas» o dejar de ir por cajas cambia los campos de la línea */
      if (t.value === 'caja') {
        const o = l.conv && l.orig ? l.orig : l,
          g = cajaDe(l.desc) || (prodDeLinea(l) || {}).caja || {};
        l.caja = { cajas: o.cantidad, n: g.n || 0, ml: g.ml || 0, precio: o.precio };
        delete l.sinCaja;
      } else {
        l.cantidad = l.caja.cajas;
        l.precio = l.caja.precio;
        delete l.caja;
        l.sinCaja = true;
        l.unidad = uni(t.value);
        l.orig = { cantidad: l.cantidad, unidad: l.unidad, precio: l.precio };
      }
      delete l.conv;
      l.alt = null;
      proponer(l, escaneo.proveedor, true);
      vCompras();
      return true;
    } else {
      if (l.caja && (c === 'cantidad' || c === 'precio')) l.caja[c === 'cantidad' ? 'cajas' : 'precio'] = parse(t.value);
      else if (c === 'cn') l.caja.n = numCaja(parse(t.value));
      else if (c === 'cml') l.caja.ml = parse(t.value);
      else if (c === 'unidad') l.unidad = uni(t.value);
      else l[c] = parse(t.value);
      /* Corregido a mano: la cuenta de la IA ya no vale */
      delete l.conv;
      l.alt = null;
      proponer(l, escaneo.proveedor, true);
    }
    q(f, '[data-out="n"]').innerHTML = notaLinea(l);
    pintaScExtra();
    return true;
  }
  if (t.dataset.sc && escaneo) {
    const l = escaneo.lineas[+t.closest('.sc-l').dataset.k];
    if (!l) return true;
    if (t.dataset.sc === 'modo') {
      l.modo = t.value;
      proponer(l, escaneo.proveedor, true);
      const f = t.closest('.sc-l');
      q(f, '[data-out="n"]').innerHTML = notaLinea(l);
      return true;
    }
    l[t.dataset.sc] = t.checked;
    /* Si se desmarca, no se vuelve a marcar solo al corregir otro dato */
    (l.dijoNo || (l.dijoNo = {}))[t.dataset.sc] = !t.checked;
    return true;
  }
  if (t.dataset.vig && ventasImp) {
    ventasImp[t.dataset.vig] = t.value;
    return true;
  }
  if (t.dataset.vil && ventasImp) {
    const l = ventasImp.lineas[+t.closest('[data-k]').dataset.k],
      c = t.dataset.vil;
    if (l) {
      if (c === 'n') l.n = Math.round(parse(t.value));
      else if (c === 'precio') l.precio = Math.round(parse(t.value) * 100) / 100;
      else if (c === 'alias') l.alias = t.checked;
      else if (c === 'renombrar') l.renombrar = t.checked;
      else if (c === 'tiempo') l.tiempo = t.value.trim().slice(0, 40);
      else if (c === 'pid') {
        l.pid = t.value;
        /* Elegido a mano: deja de ser una sugerencia y se recuerda el nombre del TPV */
        if (l.como === 'parecido' || !l.como) l.como = l.pid && l.pid !== '__nuevo' ? 'manual' : l.como;
        const y = scrollY;
        vIng();
        scrollTo(0, y);
        return true;
      }
      if ($('vi-n')) $('vi-n').textContent = textoSumar();
      const mb = t.closest('[data-mi]'),
        m = mb && ventasImp.menus[+mb.dataset.mi],
        o = mb && q(mb, '[data-out="tm"]');
      if (m && o) o.textContent = totalMenu(m) + (totalMenu(m) === 1 ? ' menú' : ' menús');
    }
    return true;
  }
  if (t.dataset.vim && ventasImp) {
    const m = ventasImp.menus[+t.closest('[data-mi]').dataset.mi];
    if (m) m.ev = t.value;
    const y = scrollY;
    vIng();
    scrollTo(0, y);
    return true;
  }
  return false;
}
function nuevoSubmit2(f) {
  if (f.id === 'form-as') {
    if (asCtl) {
      asCtl.abort();
      return true;
    }
    const i = $('as-input'),
      v = i.value;
    i.value = '';
    preguntar(v);
    return true;
  }
  if (f.id === 'form-scan') {
    if (!puede(1)) return true;
    guardarEscaneo();
    return true;
  }
  if (f.id === 'form-ventas') {
    if (!puede(2)) return true;
    guardarVentas();
    return true;
  }
  if (FORMNIV[f.id] != null && !puede(FORMNIV[f.id])) {
    toast('Tu usuario no tiene permiso para esto.');
    return true;
  }
  return false;
}
function nuevoClick2(b, a) {
  if (a === 'as-nuevo') {
    if (asCtl) asCtl.abort();
    chat.length = 0;
    pintarChat();
    return true;
  }
  if (a === 'escanear') {
    escanear();
    return true;
  }
  if (a === 'sc-releer') {
    releerAlbaran();
    return true;
  }
  if (a === 'sc-luego') {
    dejarParaLuego();
    return true;
  }
  if (a === 'sc-cancelar') {
    /* Descartar uno de la cola lo quita de ella (con un segundo toque, para no perderlo sin querer) */
    if (escaneo && escaneo.cola && escaneo.estado === 'revisar') {
      if (!confirmar(b, 'Pulsa otra vez')) return true;
      quitarDeCola(escaneo.cola);
    }
    if (escaneo && escaneo.corte) escaneo.corte.abort();
    /* Al cancelar una segunda lectura se vuelve a la revisión que ya había */
    escaneo = (escaneo && escaneo.volver) || null;
    vCompras();
    return true;
  }
  if (a === 'sc-conv' || a === 'sc-noes' || a === 'sc-crear') {
    const f = b.closest('.sc-l'),
      l = escaneo && escaneo.lineas[+f.dataset.k];
    if (!l) return true;
    if (a === 'sc-conv') {
      /* Cambiar entre la unidad del albarán y kg/L */
      if (l.conv) {
        l.alt = { cantidad: l.cantidad, unidad: l.unidad, precio: l.precio, conv: l.conv };
        delete l.conv;
        Object.assign(l, l.orig);
      } else if (l.alt) Object.assign(l, l.alt);
      l.dijoNo = Object.assign(l.dijoNo || {}, { act: false, pasar: false });
    } else if (a === 'sc-noes') {
      l.dijoNo = Object.assign(l.dijoNo || {}, { parecido: true });
      l.pid = l.antes = l.modo = '';
      l.porParecido = false;
      l.ofrecido = {};
      l.nombre = l.desc;
      /* La conversión a kg/L venía de ese producto: vuelve la unidad del albarán */
      if (l.conv) {
        l.alt = { cantidad: l.cantidad, unidad: l.unidad, precio: l.precio, conv: l.conv };
        delete l.conv;
        Object.assign(l, l.orig);
      }
    } else {
      l.forzado = true;
      l.dijoNo = Object.assign(l.dijoNo || {}, { nuevo: false });
    }
    proponer(l, escaneo.proveedor, a !== 'sc-conv');
    vCompras();
    return true;
  }
  if (a === 'sc-usar') {
    const f = b.closest('.sc-l'),
      l = escaneo && escaneo.lineas[+f.dataset.k],
      p = prod(b.dataset.id);
    if (l && p) {
      l.nombre = p.nombre;
      enlazarLinea(l, p);
      q(f, '[data-sl="nombre"]').value = p.nombre;
      q(f, '[data-out="n"]').innerHTML = notaLinea(l);
      pintaScExtra();
    }
    return true;
  }
  if (a === 'sc-quitar') {
    escaneo.lineas.splice(+b.closest('.sc-l').dataset.k, 1);
    vCompras();
    return true;
  }
  if (a === 'ventas-importar') {
    elegirPeriodoVentas();
    return true;
  }
  if (a === 'vi-crear-todos' && ventasImp) {
    ventasImp.lineas.forEach((l) => {
      if (!l.pid) l.pid = '__nuevo';
    });
    vIng();
    return true;
  }
  if (a === 'vi-cancelar') {
    ventasImp = null;
    vIng();
    return true;
  }
  if (a === 'plan-sugerir') {
    sugerirPlan();
    return true;
  }
  return false;
}
$('vista').addEventListener('click', (e) => {
  const s = e.target.closest('[data-sug]');
  if (s) preguntar(s.dataset.sug);
});
$('vista').addEventListener('keydown', (e) => {
  if (e.target.id === 'as-input' && e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    const f = $('form-as');
    if (f) f.requestSubmit();
  }
});
