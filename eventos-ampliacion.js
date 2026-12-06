/* ---- Eventos de las pantallas nuevas ---- */
function tog(l, a) {
  const k = l.indexOf(a);
  if (k >= 0) l.splice(k, 1);
  else l.push(a);
  return k < 0;
}
function nuevoInput(e) {
  const t = e.target;
  if (t.id === 'sim-pvp' || t.id === 'sim-sube') {
    calcSim();
    return true;
  }
  if (t.id === 'r-cant') {
    const p = plato(recetaId),
      v = parse(t.value);
    if (p) {
      factor = v > 0 ? v / (p.raciones > 0 ? p.raciones : 1) : 1;
      $('r-lista').innerHTML = listaRecetaHTML(p);
      $('r-rinde').textContent = 'Rinde ' + rindeF(p);
      enlacesReceta();
    }
    return true;
  }
  if (t.dataset.v) {
    const v = ventasMes(true),
      n = Math.round(parse(t.value));
    if (n > 0) v.unidades[t.dataset.v] = n;
    else delete v.unidades[t.dataset.v];
    guardar('ventas', v);
    calcIng();
    return true;
  }
  if (t.dataset.plan) {
    const v = plan(true),
      c = parse(t.value);
    if (c > 0) v.items[t.dataset.plan] = c;
    else delete v.items[t.dataset.plan];
    guardar('planes', v);
    calcPlan();
    return true;
  }
  if (t.dataset.ev) {
    const ev = evento();
    if (ev) {
      ev[t.dataset.ev] = t.dataset.ev === 'nombre' ? t.value : parse(t.value);
      guardar('eventos', ev);
      calcEv();
    }
    return true;
  }
  if (t.dataset.evsolo) {
    const ev = evento(),
      p = ev && ev.platos[+t.dataset.evsolo] ? plato(ev.platos[+t.dataset.evsolo].id) : null;
    if (p) {
      p.soloMenu = t.checked;
      guardar('platos', p, true);
    }
    return true;
  }
  if (t.dataset.evn) {
    const ev = evento();
    if (ev && ev.platos[+t.dataset.evn]) {
      ev.platos[+t.dataset.evn].n = parse(t.value);
      guardar('eventos', ev);
      calcEv();
    }
    return true;
  }
  return false;
}
function nuevoChange(e) {
  const t = e.target;
  if (t.id === 'plan-fecha') {
    if (t.value) {
      planF = t.value;
      vProduccion();
    }
    return true;
  }
  if (t.dataset.planh) {
    const v = plan(true);
    if (t.checked) v.hecho[t.dataset.planh] = true;
    else delete v.hecho[t.dataset.planh];
    guardar('planes', v, true);
    return true;
  }
  if (t.id === 'ap-tipo') {
    apTipo = t.value;
    /* Las fotos elegidas eran para el otro registro */
    FOTOS_SEL['ap-fotos'] = [];
    vAppcc();
    return true;
  }
  if (t.id === 'ap-dia') {
    if (t.value) {
      apDia = t.value;
      lim.appcc = 25;
      listaAppcc();
    }
    return true;
  }
  if (t.id === 'ap-per') {
    apPer = t.value;
    lim.appcc = 25;
    listaAppcc();
    return true;
  }
  return false;
}
function nuevoSubmit(f) {
  if (f.id === 'form-compra') {
    const imp = parse($('co-imp').value),
      msg = $('co-msg'),
      pv = $('co-prov').value.trim(),
      fe = $('co-fecha').value || hoy();
    if (!pv) {
      msg.textContent = 'Escribe el proveedor.';
      $('co-prov').focus();
      return true;
    }
    if (!(imp > 0)) {
      msg.textContent = 'Escribe el importe.';
      $('co-imp').focus();
      return true;
    }
    const rec = $('co-rec').value.trim();
    if (!rec) {
      msg.textContent = 'Escribe quién recibió la mercancía.';
      $('co-rec').focus();
      return true;
    }
    const files = [...$('co-arch').files];
    const c = nCompra({
      id: nuevoId('compras'),
      fecha: fe,
      proveedor: pv,
      albaran: $('co-alb').value.trim(),
      importe: imp,
      recibe: rec,
      creado: new Date().toISOString(),
      por: miId || '',
      area: $('co-zona').value || zonaCompra(pv),
    });
    S.compras.push(c);
    guardar('compras', c, true);
    enlazarPedido(c);
    if (files.length) adjuntarA(c, files).then(() => pant === 'compras' && listaCompras());
    if (fe.slice(0, 7) !== mesM) {
      mesM = fe.slice(0, 7);
      vCompras();
    } else {
      $('co-alb').value = '';
      $('co-imp').value = '';
      msg.textContent = 'Compra apuntada en ' + ZONATXT[c.area] + '.';
      listaCompras();
      $('co-prov').focus();
    }
    return true;
  }
  if (f.id === 'form-appcc') {
    const pt = $('ap-punto').value.trim(),
      msg = $('ap-msg'),
      vi = $('ap-valor'),
      raw = vi ? vi.value.trim() : '',
      val = raw === '' ? null : parse(raw),
      d = new Date();
    if (!pt) {
      msg.textContent = 'Escribe el equipo, la zona o el proveedor.';
      $('ap-punto').focus();
      return true;
    }
    if (apTipo === 'temp' && val == null) {
      msg.textContent = 'Escribe la temperatura.';
      vi.focus();
      return true;
    }
    const tipo = apTipo,
      fts = fotosSel('ap-fotos').slice(),
      btn = f.querySelector('button[type=submit]');
    if (!fts.length) {
      const falta = tipo === 'limpieza' ? 'Falta la foto o el vídeo: sin ellos no se puede enviar.' : 'Falta la foto: sin ella no se puede enviar.';
      msg.textContent = falta;
      toast(falta);
      const c = $('ap-fotos');
      if (c) c.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return true;
    }
    if (btn && btn.disabled) return true;
    const ok = tipo === 'temp' ? (/congel/i.test(pt) ? val <= -18 : val <= 5) : $('ap-ok').checked,
      quien = $('ap-quien').value.trim();
    if (quien) {
      et.resp = quien;
      mem('bbc.resp', quien);
    }
    const a = nAppcc({
      id: nuevoId('appcc'),
      fecha: hoy(),
      hora: pad(d.getHours()) + ':' + pad(d.getMinutes()),
      tipo: tipo,
      punto: pt,
      valor: val,
      ok: ok,
      nota: $('ap-nota').value.trim(),
      quien: quien,
      por: miId || '',
      area: zonaNueva(),
    });
    /* Primero las fotos: el registro solo se envía si al menos una ha quedado guardada.
       El botón se bloquea mientras tanto para que nadie lo mande dos veces */
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Enviando…';
    }
    msg.textContent = fts.some(esVideoArch) ? 'Subiendo fotos y vídeos… puede tardar, no cierres la app.' : 'Subiendo las fotos… no cierres la app.';
    const suelta = () => {
      if (btn && btn.isConnected) {
        btn.disabled = false;
        btn.textContent = 'Enviar registro';
      }
    };
    fotosA(
      a,
      fts,
      (h, n) => {
        if ($('ap-fotos-msg')) $('ap-fotos-msg').textContent = 'Subiendo ' + h + ' de ' + n + (fts.some(esVideoArch) ? (n === 1 ? ' archivo…' : ' archivos…') : n === 1 ? ' foto…' : ' fotos…');
      },
      true,
    ).then(
      (r) => {
        if (!a.fotos.length) {
          suelta();
          if ($('ap-msg')) $('ap-msg').textContent = fts.some(esVideoArch) ? 'No se ha enviado: no se pudo subir ningún archivo. Prueba con otra foto o un vídeo más corto.' : 'No se ha enviado: la foto no se pudo abrir. Haz otra.';
          return;
        }
        S.appcc.push(a);
        guardar('appcc', a, true);
        const t = (ok ? '✓ Registro enviado' : 'Enviado como incidencia: anota qué se hizo para corregirlo') + (r.pendientes ? '. Sin conexión: las fotos se terminarán de subir solas.' : '.');
        toast(t);
        apDia = hoy();
        if (pant !== 'appcc') return;
        if (apTipo === tipo) {
          vaciarFotosCampo('ap-fotos');
          $('ap-punto').value = '';
          if ($('ap-valor')) $('ap-valor').value = '';
          $('ap-nota').value = '';
          $('ap-dia').value = apDia;
          $('ap-msg').textContent = t;
          if ($('ap-fotos-msg')) $('ap-fotos-msg').textContent = '';
        }
        suelta();
        listaAppcc();
        pintaGaleria();
      },
      () => {
        suelta();
        if ($('ap-msg')) $('ap-msg').textContent = 'No se ha podido enviar. Inténtalo de nuevo.';
      },
    );
    return true;
  }
  return false;
}
function nuevoClick(b, a) {
  if (a === 'alg-prod') {
    const p = prod(b.closest('.editor').dataset.id);
    if (p) {
      b.setAttribute('aria-pressed', String(tog(p.alergenos, b.dataset.a)));
      guardar('productos', p);
    }
    return true;
  }
  if (a === 'alg-plato') {
    const p = plato();
    if (p) {
      b.setAttribute('aria-pressed', String(tog(p.alergenos, b.dataset.a)));
      guardar('platos', p);
      calcExtra();
    }
    return true;
  }
  if (a === 'visto-alerta') {
    const p = prod(b.closest('[data-id]').dataset.id);
    if (p) {
      p.anterior = 0;
      guardar('productos', p, true);
      vAlertas();
    }
    return true;
  }
  if (a === 'cambiar-prov') {
    if (!confirmar(b, 'Pulsa otra vez para cambiar')) return true;
    const f = b.closest('[data-de]'),
      de = f.dataset.de,
      al = prod(f.dataset.a);
    let n = 0;
    if (al)
      S.platos.forEach((pl) => {
        let ch = false;
        pl.ingredientes.forEach((i) => {
          if (i.productoId === de) {
            i.productoId = al.id;
            i.nombre = al.nombre;
            i.precio = al.precio;
            i.unidad = al.unidad;
            ch = true;
          }
        });
        if (ch) {
          n++;
          guardar('platos', pl);
        }
      });
    toast('Cambiado en ' + n + (n === 1 ? ' ficha' : ' fichas'));
    vComparar();
    return true;
  }
  if (a === 'ev-nuevo') {
    const ev = nEvento({ id: nuevoId('eventos'), nombre: '', pax: 0, platos: [] });
    S.eventos.push(ev);
    evId = ev.id;
    guardar('eventos', ev);
    vEventos();
    $('ev-nombre').focus();
    return true;
  }
  if (a === 'ev-abrir') {
    evId = b.dataset.id;
    vEventos();
    return true;
  }
  if (a === 'ev-volver') {
    evId = null;
    vEventos();
    return true;
  }
  if (a === 'ev-add') {
    const ev = evento(),
      id = $('ev-sel').value;
    if (ev && id) {
      ev.platos.push({ id: id, n: 1, tiempo: '' });
      guardar('eventos', ev);
      vEventos();
    }
    return true;
  }
  if (a === 'ev-quitar') {
    const ev = evento();
    if (ev) {
      ev.platos.splice(+b.closest('[data-k]').dataset.k, 1);
      guardar('eventos', ev);
      vEventos();
    }
    return true;
  }
  if (a === 'ev-borrar') {
    if (!confirmar(b, 'Pulsa otra vez')) return true;
    borrar('eventos', evId);
    evId = null;
    vEventos();
    return true;
  }
  if (a === 'ap-borrar') {
    if (!confirmar(b, '¿Eliminar?')) return true;
    const id = b.closest('.row').dataset.id,
      r = S.appcc.find((x) => x.id === id);
    borrar('appcc', id);
    /* Si era tuyo y llevaba fotos, se borran ya (era un error); el resto se borra solo a su hora */
    if (r && esMio(r) && r.fotos.length && enNube()) sb.storage.from(LIMP).remove(r.fotos.map((f) => f.ruta)).catch(() => {});
    listaAppcc();
    if (apTipo === 'limpieza') pintaGaleria();
    toast('Registro eliminado.');
    return true;
  }
  if (a === 'co-borrar') {
    if (!confirmar(b, 'Pulsa otra vez')) return true;
    const id = b.closest('[data-id]').dataset.id,
      c = S.compras.find((x) => x.id === id);
    /* Las pruebas se quedan en el almacén hasta el ZIP del mes, por si hay que recuperar la compra.
       Si la subiste tú y la borras, era un error: sus archivos se borran ya. */
    borrar('compras', id);
    if (c && esMio(c) && !puede(2) && c.archivos.length) {
      borrarArchivos(c.archivos.map((x) => x.ruta)).catch(() => {});
      c.archivos = [];
    }
    listaCompras();
    if (c && c.archivos.length) toast('Compra eliminada. Sus archivos se guardan hasta que pase el plazo del archivo.');
    return true;
  }
  if (a === 'arch-ver') {
    verArchivo(b.closest('[data-id]').dataset.id, +b.dataset.k);
    return true;
  }
  if (a === 'arch-add') {
    const c = S.compras.find((x) => x.id === b.closest('[data-id]').dataset.id);
    if (c)
      elegirArchivos('image/*,.pdf,.xlsx,.xls,.csv', true).then((fs) =>
        adjuntarA(c, fs).then((n) => {
          if (n) {
            toast(n === 1 ? 'Prueba guardada.' : n + ' pruebas guardadas.');
            listaCompras();
          }
        }),
      );
    return true;
  }
  if (a === 'arch-zip') {
    zipDelMes(b.dataset.m);
    return true;
  }
  if (a === 'modo-cocina') {
    abrirCocina();
    return true;
  }
  return false;
}
