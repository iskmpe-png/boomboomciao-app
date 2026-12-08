/* ---- Fichaje: avisos al móvil ----
   Entrada (10 min antes del turno), recordatorio de descanso, fin de pausa y turno excedido.
   Cada persona activa los avisos en su propio móvil con «Activar avisos» (en Fichar). El servidor los envía
   aunque la app esté cerrada (script 021 y función «fichaje-avisos»). Usa el mismo permiso y la misma
   suscripción del móvil que los avisos de Turnos (avisos.js), que se carga antes. En iPhone hace falta iOS 16.4
   o superior y la app añadida a la pantalla de inicio. */
const FAV = { estado: '', leido: 0, msg: '' };
async function favLlamar(cuerpo) {
  let r;
  try {
    r = await fetch(CFG.url + '/functions/v1/fichaje-avisos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: CFG.key },
      body: JSON.stringify(cuerpo),
    });
  } catch (e) {
    throw new Error('Sin conexión. Revisa internet y vuelve a intentarlo.');
  }
  let d = {};
  try {
    d = await r.json();
  } catch (e) {}
  if (r.status === 404) throw new Error('Los avisos de fichaje todavía no están activados en el servidor (falta la función «fichaje-avisos»).');
  if (!r.ok) throw new Error(d.error || 'El servidor de avisos no responde.');
  return d;
}
/* ¿Este móvil ya está apuntado para los avisos de fichaje? */
async function favComprobar() {
  if (!enNube() || !pushSoporte()) return 'no';
  const s = await pushActual();
  if (!s || Notification.permission !== 'granted') return 'off';
  const r = await sb.from('push_suscripciones').select('id').eq('endpoint', s.endpoint).limit(1);
  if (r.error) return /does not exist|schema cache|42P01/i.test(r.error.message || '') ? 'falta' : 'off';
  return r.data && r.data.length ? 'on' : 'off';
}
async function favActivar() {
  if (Notification.permission === 'denied') throw new Error('Este móvil tiene bloqueadas las notificaciones de la app. Actívalas en los ajustes del móvil y vuelve a intentarlo.');
  const per = await Notification.requestPermission();
  if (per !== 'granted') throw new Error('Sin permiso no se pueden enviar avisos. Pulsa «Permitir» cuando el móvil lo pregunte.');
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, ko) => setTimeout(() => ko(new Error('La app todavía se está instalando en el móvil. Ciérrala, vuelve a abrirla y prueba otra vez.')), 10000)),
  ]);
  let s = await reg.pushManager.getSubscription();
  if (!s) {
    const k = await favLlamar({ accion: 'clave' });
    if (!k.clave) throw new Error('El servidor de avisos no tiene llave.');
    try {
      s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(k.clave) });
    } catch (e) {
      throw new Error('Este móvil no ha podido apuntarse a los avisos (' + (e.name || 'error') + ').');
    }
  }
  const j = s.toJSON();
  const r = await sb.rpc('fichaje_push_guardar', { p_rid: rid, p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_ua: navigator.userAgent.slice(0, 200) });
  if (r.error) throw new Error(/function|schema/i.test(r.error.message || '') ? 'Falta ejecutar el script 021 en la base de datos.' : r.error.message);
}
async function favQuitar() {
  const s = await pushActual();
  if (!s) return;
  /* Solo se borra la fila de los avisos de fichaje: la suscripción del móvil sigue para los avisos de Turnos */
  const r = await sb.from('push_suscripciones').delete().eq('endpoint', s.endpoint);
  if (r.error) throw new Error(r.error.message);
}
function favInterior() {
  const e = FAV.estado;
  if (window.claude || !enNube()) return '<p class="hint">Los avisos llegan a la app instalada en el móvil, con la sesión iniciada.</p>';
  if (esIOS() && !instalada()) return '<p class="hint">En iPhone, primero añade la app a la pantalla de inicio: en Safari pulsa <b>Compartir</b> › <b>Añadir a pantalla de inicio</b>. Ábrela desde ese icono y vuelve aquí (necesita iOS 16.4 o superior).</p>';
  if (!pushSoporte() || e === 'no') return '<p class="hint">Este navegador no admite notificaciones. En Android usa Chrome; en iPhone, la app añadida a la pantalla de inicio.</p>';
  if (e === 'falta') return '<p class="hint">Los avisos de fichaje todavía no están instalados en la base de datos (falta el script 021).</p>';
  if (!e) return '<p class="hint">Comprobando…</p>';
  return (
    (e === 'on'
      ? '<p><span class="pill ok">Activados</span> Te avisamos antes de tu turno, al pasarte de la pausa o si sigues fichado al terminar.</p><div class="acciones"><button class="btn small" type="button" data-fav="off">Desactivar los avisos de fichaje</button></div>'
      : '<p class="hint">Recibe un aviso 10 minutos antes de tu turno si aún no has fichado, y otro si te pasas de la pausa o del turno.</p><div class="acciones"><button class="btn primary" type="button" data-fav="on">Activar avisos</button></div>') +
    (FAV.msg ? '<p class="hint" role="status">' + esc(FAV.msg) + '</p>' : '')
  );
}
function favHTML() {
  if (!FAV.leido || Date.now() - FAV.leido > 60000) {
    FAV.leido = Date.now();
    favComprobar().then(
      (e) => {
        FAV.estado = e;
        favPinta();
      },
      () => {
        FAV.estado = 'off';
        favPinta();
      },
    );
  }
  return '<section class="card" id="fav-card"><h3>Avisos de fichaje</h3><div id="fav-est">' + favInterior() + '</div></section>';
}
function favPinta() {
  if ($('fav-est')) $('fav-est').innerHTML = favInterior();
}
$('vista').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-fav]');
  if (!b) return;
  b.disabled = true;
  FAV.msg = '';
  try {
    if (b.dataset.fav === 'on') {
      await favActivar();
      toast('Avisos de fichaje activados en este móvil.');
    } else {
      await favQuitar();
      toast('Avisos de fichaje desactivados en este móvil.');
    }
    FAV.estado = await favComprobar();
  } catch (er) {
    FAV.msg = er.message || 'No se pudo.';
  }
  FAV.leido = Date.now();
  favPinta();
});
