/* ---- Club de socios: alta, tarjeta, preferencias y baja ----
   Página aparte de la app del equipo. No usa analítica ni cookies; solo guarda en el teléfono la clave
   de la tarjeta para volver a verla. */
(() => {
  const VERSION = 'club-0.5';
  const CFG = window.BBC_SUPABASE || {},
    L = CFG.legal || {},
    P = new URLSearchParams(location.search),
    rid = P.get('l') || '',
    origen = P.get('o') || 'web',
    caja = document.getElementById('alta'),
    LLAVE = 'bbc-club.' + rid;
  const $ = (i) => document.getElementById(i);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const dato = (v, que) => (v ? esc(v) : '<span class="falta">[' + que + ' pendiente]</span>');
  /* La clave de la tarjeta también se tiene en memoria: en modo privado el navegador no deja guardarla */
  let enMemoria = '';
  const clave = (v) => {
    if (v !== undefined) enMemoria = v;
    try {
      if (v === undefined) return enMemoria || localStorage.getItem(LLAVE) || '';
      if (v) localStorage.setItem(LLAVE, v);
      else localStorage.removeItem(LLAVE);
    } catch (e) {}
    return v || (v === undefined ? enMemoria : '');
  };
  const guardada = (si) => {
    try {
      if (si === undefined) return localStorage.getItem(LLAVE + '.guardada') === clave();
      localStorage.setItem(LLAVE + '.guardada', clave());
    } catch (e) {}
    return false;
  };
  /* El enlace personal: la clave va detrás de # y por eso no viaja al servidor que sirve la página */
  const enlacePersonal = () => new URL('club.html?l=' + rid + '#t=' + clave(), location.href.split('#')[0]).href;
  const guardarHTML = () =>
    '<div class="guardar' + (guardada() ? '' : ' falta-guardar') + '" id="guardar"><h3>' + (guardada() ? 'Tu enlace personal' : 'Guarda tu tarjeta') + '</h3>' +
    '<p>Si cambias de móvil o se borra el navegador, la abres con tu enlace. Es personal: quien lo tenga puede usar tu tarjeta.</p><div class="botones">' +
    (navigator.share ? '<button type="button" id="g-share">Guardar mi tarjeta</button>' : '') +
    '<a class="suave" id="g-mail" href="mailto:?subject=' + encodeURIComponent('Mi tarjeta del club') + '&body=' + encodeURIComponent('Abre este enlace para ver tu tarjeta. No lo compartas.\n\n' + enlacePersonal()) + '">Enviármela por correo</a>' +
    '<button type="button" class="suave" id="g-copy">Copiar enlace</button></div><p id="g-msg" role="status"></p></div>';
  function activaGuardar() {
    const hecho = (t) => {
      guardada(true);
      if (!$('guardar')) return;
      $('guardar').classList.remove('falta-guardar');
      $('g-msg').textContent = t;
    };
    if ($('g-share'))
      $('g-share').addEventListener('click', async () => {
        try {
          await navigator.share({ title: 'Mi tarjeta del club', text: 'Mi tarjeta del club (enlace personal)', url: enlacePersonal() });
          hecho('Hecho. Búscalo donde lo hayas enviado o guardado.');
        } catch (e) {}
      });
    $('g-mail').addEventListener('click', () => hecho('Se abre tu correo: envíatelo a ti.'));
    $('g-copy').addEventListener('click', () => {
      navigator.clipboard.writeText(enlacePersonal()).then(
        () => hecho('Enlace copiado: pégalo en tus notas o en un mensaje para ti.'),
        () => window.prompt('Copia tu enlace', enlacePersonal()),
      );
    });
  }
  const pon = (h) => (caja.innerHTML = h);
  if (CFG.entorno === 'pruebas') $('prueba').hidden = false;
  const completo = CFG.url && window.supabase && /^[0-9a-f-]{36}$/i.test(rid);
  const sb = completo && window.supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'bbc-club' } });
  const rpc = async (n, a) => {
    const r = await sb.rpc(n, a);
    if (r.error) throw r.error;
    return r.data;
  };
  const marcas = (v) =>
    [
      ['correo', 'Quiero recibir promociones por correo.'],
      ['movil', 'Quiero recibirlas por SMS o WhatsApp.'],
      ['perfil', 'Quiero ofertas según mis gustos y visitas.'],
    ]
      .map((m) => '<label class="marca"><input type="checkbox" id="m-' + m[0] + '"' + (v && v[m[0]] ? ' checked' : '') + '> <span>' + m[1] + '</span></label>')
      .join('');
  const legal = () =>
    '<details><summary>Protección de datos y condiciones</summary><ul>' +
    '<li><b>Responsable:</b> ' + dato(L.responsable, 'razón social') + ' · ' + dato(L.cif, 'CIF') + ' · ' + dato(L.direccion, 'domicilio') + '.</li>' +
    '<li><b>Para qué:</b> gestionar tu alta en el club, tus sellos (el día de cada visita en la que enseñas la tarjeta) y las ventajas que usas (la fecha de nacimiento, si la das, para el detalle de cumpleaños) y, solo si marcas las casillas, enviarte ofertas por el medio elegido o adaptarlas a tus visitas.</li>' +
    '<li><b>Base:</b> tu alta (condiciones del club) y tu consentimiento para cada tipo de envío. Puedes retirarlo cuando quieras.</li>' +
    '<li><b>Quién los recibe:</b> los proveedores técnicos necesarios (base de datos en la Unión Europea). No se venden.</li>' +
    '<li><b>Cuánto tiempo:</b> mientras seas socio. Al darte de baja se borran.</li>' +
    '<li><b>Tus derechos:</b> acceso, rectificación, supresión, oposición, limitación y portabilidad en ' + dato(L.email, 'correo de privacidad') + '. Puedes reclamar ante la AEPD (aepd.es).</li>' +
    '<li><b>Condiciones:</b> alta gratuita, para mayores de 18 años, personal e intransferible. Una tarjeta por persona y correo. Un sello por visita y día, al enseñar la tarjeta. Ventajas: café o postre invitado al estrenar la tarjeta; invitación en la octava visita; un detalle durante el mes de cumpleaños, si facilitas la fecha; y primicia de carta nueva y noches especiales, si aceptas los avisos.</li></ul></details>';

  async function alta() {
    const i = await rpc('club_info', { p_rid: rid });
    if (!i) return pon('<h2>Únete</h2><p>No encuentro ese restaurante.</p>');
    if (!i.abierto) return pon('<h2>Abrimos muy pronto</h2><p>El alta todavía no está abierta. Pregunta en sala por la fecha.</p>');
    pon(
      '<div><h2>Únete gratis</h2><p>Un minuto y ya tienes tu tarjeta.</p></div><form id="f" novalidate>' +
        '<label>Nombre<input id="nombre" autocomplete="given-name" maxlength="80" required></label>' +
        '<label>Correo<input id="correo" type="email" autocomplete="email" maxlength="120" required></label>' +
        '<label>Móvil (opcional)<input id="tel" type="tel" autocomplete="tel" maxlength="20"></label>' +
        '<label>Fecha de nacimiento (opcional, para tu detalle de cumpleaños)<input id="nac" type="date" autocomplete="bday"></label>' +
        '<label class="marca"><input type="checkbox" id="mayor"> <span>Tengo 18 años o más y acepto las condiciones del club. *</span></label>' +
        marcas() +
        '<button type="submit">Unirme gratis</button><p id="msg" role="alert"></p></form>',
    );
    $('f').addEventListener('submit', async (e) => {
      e.preventDefault();
      const b = e.target.querySelector('button');
      b.disabled = true;
      $('msg').textContent = '';
      try {
        const r = await rpc('club_alta', {
          p_rid: rid, p_nombre: $('nombre').value, p_correo: $('correo').value, p_movil: $('tel').value || null, p_nacimiento: $('nac').value || null,
          p_mayor: $('mayor').checked, p_condiciones: $('mayor').checked, p_acepta_correo: $('m-correo').checked, p_acepta_movil: $('m-movil').checked, p_acepta_perfil: $('m-perfil').checked,
          p_version: VERSION, p_origen: origen,
        });
        if (!r.ok) {
          b.disabled = false;
          return ($('msg').textContent = r.error);
        }
        clave(r.clave);
        await tarjeta();
      } catch (err) {
        b.disabled = false;
        $('msg').textContent = 'No se ha podido completar el alta. Revisa la conexión.';
      }
    });
  }
  /* Sellos y código del momento: se renueva solo mientras la tarjeta está a la vista */
  let reloj = 0,
    qrPuesto = '';
  function pararReloj() {
    clearInterval(reloj);
    reloj = 0;
  }
  async function pintaVivo() {
    const o = $('vivo');
    if (!o) return pararReloj();
    let t;
    try {
      t = await rpc('club_tarjeta', { p_clave: clave() });
    } catch (e) {
      /* Sin la parte de sellos o sin conexión: se deja lo que hubiera */
      if (!qrPuesto) o.innerHTML = '<p>Ahora mismo no se pueden cargar tus sellos.</p>';
      return;
    }
    if (!t || !$('vivo')) return;
    if (!$('qr')) {
      qrPuesto = '';
      o.innerHTML = '<p><b>Enseña este código al pedir la cuenta</b></p><div id="qr" role="img" aria-label="Código de tu tarjeta"></div><p id="cifras"></p><div id="sellos"></div><div id="premios"></div>';
    }
    if (qrPuesto !== t.qr && window.qrcode) {
      const q = window.qrcode(0, 'M');
      q.addData(t.qr);
      q.make();
      $('qr').innerHTML = q.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
      qrPuesto = t.qr;
    }
    $('cifras').innerHTML = 'Si no se lee: socio <b>' + String(t.numero).padStart(6, '0') + '</b>, código <b>' + esc(t.codigo.slice(0, 3) + ' ' + t.codigo.slice(3)) + '</b>';
    $('sellos').innerHTML =
      '<h3>Tus sellos</h3><ol class="sellos" aria-label="' + t.progreso + ' de 8 sellos">' +
      [1, 2, 3, 4, 5, 6, 7, 8].map((n) => '<li' + (n <= t.progreso ? ' class="si"' : '') + '>' + (n <= t.progreso ? '✓' : n === 8 ? '★' : n) + '</li>').join('') +
      '</ol><p>' + (t.progreso >= 8 ? '¡Completa! Pide tu invitación.' : 'Te ' + (8 - t.progreso === 1 ? 'falta 1 visita' : 'faltan ' + (8 - t.progreso) + ' visitas') + ' para tu invitación.') + (t.hoy ? ' La visita de hoy ya cuenta.' : '') + '</p>';
    $('premios').innerHTML = t.premios.length ? '<h3>Para ti</h3><ul class="premios">' + t.premios.map((p) => '<li>' + esc(p.texto) + '</li>').join('') + '</ul>' : '';
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && $('vivo')) pintaVivo();
  });

  async function tarjeta(aviso) {
    const f = await rpc('club_ficha', { p_clave: clave() });
    if (!f) {
      clave('');
      return alta();
    }
    pon(
      '<div class="tarjeta"><h3>Club ' + esc(f.local) + '</h3><div class="numero">' + String(f.numero).padStart(6, '0') + '</div><div>' + esc(f.nombre) + ' · Socio gratuito</div></div>' +
        '<div id="vivo" class="vivo"><p>Cargando tus sellos…</p></div>' +
        guardarHTML() +
        '<form id="p"><h3>Mis avisos</h3>' + marcas(f) + '<button type="submit">Guardar</button><p id="msg" role="status">' + esc(aviso || '') + '</p></form>' +
        '<button type="button" class="suave" id="baja">Darme de baja y borrar mis datos</button>',
    );
    /* Quien ya es socio ve su tarjeta nada más entrar */
    if (!aviso) caja.scrollIntoView();
    activaGuardar();
    pararReloj();
    qrPuesto = '';
    pintaVivo();
    reloj = setInterval(() => {
      if (!document.hidden) pintaVivo();
    }, 20000);
    if (!f.tiene_movil) $('m-movil').disabled = true;
    $('p').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await rpc('club_preferencias', { p_clave: clave(), p_correo: $('m-correo').checked, p_movil: $('m-movil').checked, p_perfil: $('m-perfil').checked });
        await tarjeta('Guardado.');
      } catch (err) {
        $('msg').textContent = 'No se ha podido guardar.';
      }
    });
    $('baja').addEventListener('click', async () => {
      if (!window.confirm('Se borrarán tus datos del club. ¿Seguir?')) return;
      try {
        await rpc('club_baja', { p_clave: clave() });
        clave('');
        pararReloj();
        pon('<h2>Baja hecha</h2><p>Hemos borrado tus datos del club. Gracias.</p>');
      } catch (err) {
        $('msg').textContent = 'No se ha podido completar la baja.';
      }
    });
  }
  document.getElementById('legal').innerHTML = legal();
  if (!completo) return pon('<h2>Únete</h2><p>Para apuntarte, escanea el código QR que hay en tu mesa.</p>');
  /* Si se llega con el enlace personal, se abre esa tarjeta y se quita la clave de la barra */
  const pase = /^#t=([0-9a-f]{48})$/.exec(location.hash);
  if (pase) history.replaceState(null, '', location.pathname + location.search);
  window.addEventListener('hashchange', () => {
    if (/^#t=/.test(location.hash)) location.reload();
  });
  async function entrar() {
    if (pase) {
      if (await rpc('club_ficha', { p_clave: pase[1] })) {
        clave(pase[1]);
        guardada(true);
        return tarjeta();
      }
    }
    await (clave() ? tarjeta() : alta());
    if (pase) {
      caja.insertAdjacentHTML('afterbegin', '<p class="falta" role="alert">Ese enlace ya no vale. Pide en el restaurante que te recuperen la tarjeta.</p>');
      caja.scrollIntoView();
    }
  }
  entrar().catch(() => pon('<h2>Únete</h2><p>Ahora mismo no se puede completar. Inténtalo más tarde.</p>'));
})();
