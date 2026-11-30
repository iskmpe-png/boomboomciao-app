/* ---- Club de socios, visto por dirección (usuario maestro) ----
   Abrir o cerrar el alta, el QR para mesas y redes, y quién se ha apuntado (script 013). */
const CL = { d: null, leido: 0, q: '' };
const errCl = (e) => (/does not exist|schema cache|PGRST20|42P01/i.test((e && (e.message || e.code)) || '') ? 'Falta instalar el script 013 en la base de datos.' : errTxt(e));
const enlaceClub = (origen) => new URL('club.html?l=' + rid + '&o=' + origen, location.href.split('#')[0]).href;
async function leerClub() {
  const [c, l] = await Promise.all([
    sb.from('club_config').select('abierto').eq('restaurante_id', rid).maybeSingle(),
    todas(() => sb.from('club_socios').select('id,numero,nombre,correo,movil,acepta_correo,acepta_movil,acepta_perfil,origen,creado,confirmado').eq('restaurante_id', rid).order('numero', { ascending: false })),
  ]);
  if (c.error) throw c.error;
  CL.d = { abierto: !!(c.data && c.data.abierto), socios: l };
  CL.leido = Date.now();
}
/* Los socios que casan con la búsqueda; sin búsqueda, las últimas altas */
function sociosHTML() {
  const q = norm(CL.q).trim(),
    l = q ? CL.d.socios.filter((s) => norm(s.nombre + ' ' + s.correo + ' ' + String(s.numero).padStart(6, '0')).includes(q)) : CL.d.socios;
  return (
    l
      .slice(0, 50)
      .map((s) => '<li><span><b>' + String(s.numero).padStart(6, '0') + ' · ' + esc(s.nombre) + '</b><small>' + esc(s.correo) + ' · ' + diaTxt(diaMad(s.creado)) + ' · ' + esc(s.origen) + '</small></span><span class="acciones"><span class="est ' + (s.confirmado ? 'ok">Confirmado' : 'aviso">Sin confirmar') + '</span><button type="button" class="btn small" data-cl="recuperar" data-n="' + s.numero + '">Recuperar tarjeta</button></span></li>')
      .join('') || '<li><span class="hint">' + (q ? 'Nadie con esos datos.' : 'Aún no hay socios.') + '</span></li>'
  );
}
function clubHTML() {
  const d = CL.d;
  if (!d) return '<section class="card estado"><strong>Cargando el club…</strong></section>';
  const si = (k) => d.socios.filter((s) => s[k]).length,
    falta = !(CFG && CFG.legal && CFG.legal.responsable && CFG.legal.email);
  return (
    (falta ? '<p class="est mal">Antes de apuntar a clientes de verdad faltan los datos legales de la empresa, el delegado de datos y la confirmación por correo</p>' : '') +
    '<section class="card hoy-turno"><div><span class="rotulo">Alta de socios</span><span class="cifra">' + (d.abierto ? 'Abierta' : 'Cerrada') + '</span></div><button class="btn ' + (d.abierto ? 'danger' : 'oro') + '" type="button" data-cl="abrir" data-v="' + (d.abierto ? '0' : '1') + '">' + (d.abierto ? 'Cerrar el alta' : 'Abrir el alta') + '</button></section>' +
    '<div class="hoy-dos"><div class="loseta marino"><span>Socios</span><b>' + d.socios.length + '</b></div><div class="loseta oro"><span>Aceptan correo</span><b>' + si('acepta_correo') + '</b></div></div>' +
    '<section class="card col"><h3>QR para las mesas</h3><div id="cl-qr" style="width:min(260px,100%);background:#fff;padding:12px;border-radius:18px"></div>' +
    '<div class="acciones"><a class="btn small" href="' + esc(enlaceClub('mesa')) + '" target="_blank" rel="noopener">Abrir la página</a><button class="btn small" type="button" data-cl="copiar" data-o="redes">Copiar enlace para redes</button></div></section>' +
    '<section class="card col"><h3>Socios</h3><input id="cl-q" type="search" autocomplete="off" aria-label="Buscar socio por nombre, correo o número" placeholder="Buscar por nombre, correo o número" value="' + esc(CL.q) + '"><ul class="fich-lista" id="cl-lista">' +
    sociosHTML() +
    '</ul></section><p class="hint">No envíe promociones a correos sin confirmar. El envío y la confirmación llegarán con el proveedor de correo.</p>' +
    '<p class="hint" id="fi-msg" role="status"></p>'
  );
}
async function pintaClub() {
  ponPantalla('club', clubHTML());
  const o = $('cl-qr');
  if (!o || o.firstChild) return;
  try {
    await cargarLib('qrcode-generator.js?v=40', 'qrcode');
    const q = window.qrcode(0, 'M');
    q.addData(enlaceClub('mesa'));
    q.make();
    if ($('cl-qr')) $('cl-qr').innerHTML = q.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
  } catch (e) {}
}
function vClub() {
  if (!hayFichaje()) return sinNube('club');
  if (!esMaestro()) return ponPantalla('club', '<section class="card estado"><strong>Solo el usuario maestro</strong></section>');
  pintaClub();
  if (CL.d && Date.now() - CL.leido < 15000) return;
  leerClub()
    .then(() => {
      if (pant === 'club') pintaClub();
    })
    .catch((e) => ponPantalla('club', '<section class="card estado"><strong>No se pudo cargar el club</strong><span>' + esc(errCl(e)) + '</span></section>'));
}
/* Enlace nuevo para quien perdió su tarjeta. El anterior deja de valer: solo con la persona delante */
async function recuperarTarjeta(numero, boton) {
  const s = CL.d && CL.d.socios.find((x) => x.numero === numero);
  if (!s) return;
  if (!window.confirm('Comprueba en persona que es ' + s.nombre + ': que te enseñe el correo ' + s.correo + '. Su enlace anterior dejará de funcionar. ¿Seguir?')) return;
  boton.disabled = true;
  const r = await sb.rpc('club_recuperar', { p_rid: rid, p_numero: numero });
  boton.disabled = false;
  if (r.error) return toast(/PGRST202|42883|does not exist|schema cache/i.test((r.error.message || '') + (r.error.code || '')) ? 'Falta instalar el script 017 en la base de datos.' : errTxt(r.error));
  if (!r.data.ok) return toast(r.data.error);
  const url = enlaceClub('caja') + '#t=' + r.data.clave;
  capa(
    capaTop('Tarjeta de ' + r.data.nombre, 'Socio ' + String(numero).padStart(6, '0')) +
      '<div class="col"><p>Que escanee este código con la cámara de su móvil. Se le abrirá su tarjeta con sus sellos.</p><div id="cl-qr-r" style="width:min(260px,100%);margin:0 auto;background:#fff;padding:12px;border-radius:18px"></div>' +
      '<p class="hint">No lo fotografíes ni lo envíes a otra persona.</p><div class="acciones"><button type="button" class="btn" id="cl-copiar-r">Copiar enlace</button><button type="button" class="btn primary" data-capa="cerrar">Hecho</button></div></div>',
  );
  $('cl-copiar-r').onclick = () =>
    navigator.clipboard.writeText(url).then(
      () => toast('Enlace copiado.'),
      () => window.prompt('Copia este enlace', url),
    );
  try {
    await cargarLib('qrcode-generator.js?v=40', 'qrcode');
    const q = window.qrcode(0, 'M');
    q.addData(url);
    q.make();
    if ($('cl-qr-r')) $('cl-qr-r').innerHTML = q.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
  } catch (e) {
    if ($('cl-qr-r')) $('cl-qr-r').textContent = 'No se pudo dibujar el código: usa «Copiar enlace».';
  }
}
$('vista').addEventListener('input', (e) => {
  if (e.target.id !== 'cl-q' || !CL.d) return;
  CL.q = e.target.value;
  if ($('cl-lista')) $('cl-lista').innerHTML = sociosHTML();
});
$('vista').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-cl]');
  if (!b) return;
  if (b.dataset.cl === 'copiar') {
    const u = enlaceClub(b.dataset.o);
    navigator.clipboard.writeText(u).then(
      () => toast('Enlace copiado.'),
      () => window.prompt('Copia este enlace', u),
    );
    return;
  }
  if (b.dataset.cl === 'recuperar') return recuperarTarjeta(Number(b.dataset.n), b);
  const abrir = b.dataset.v === '1';
  if (abrir && !window.confirm('Cualquiera con el enlace podrá apuntarse. ¿Abrir el alta?')) return;
  const r = await sb.rpc('club_abrir', { p_rid: rid, p_abierto: abrir });
  if (r.error) return toast(errCl(r.error));
  CL.leido = 0;
  pintar();
});
