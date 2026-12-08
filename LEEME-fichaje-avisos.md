# Fichaje: auto-cierre, corrección de salida y avisos push (fases 1 y 2)

Estado: **preparado y probado en local. NO desplegado. NO aplicado en ninguna base de datos.**
Rama: `fichaje-avisos`. No incluye geolocalización (fase 3).

## Qué incluye
- `020-fichaje-autocierre.sql`: columna `fichajes.salida_auto` (la rellena un trigger) y medio `auto`; `fichaje_autocierre()` (pg_cron cada 5 min: cierra con salida automática las jornadas abiertas cuando termina el turno + 30 min de tolerancia, cerrando también la pausa abierta); `fichaje_corregir_salida()` (solo dueño y encargado, con `es_encargado` del 019).
- `021-fichaje-avisos.sql`: tabla `push_suscripciones` (RLS: cada usuario solo ve y borra las suyas; se guarda con `fichaje_push_guardar`), `fichaje_avisos_enviados`, `fichaje_avisos_pendientes()` (entrada 10 min antes, descanso a las 4 h, fin de pausa a los 15 min, turno excedido) y `fichaje_avisos_lanzar()` (pg_cron cada minuto, llama a la Edge Function solo si hay avisos).
- `funcion-fichaje-avisos.ts`: Edge Function `fichaje-avisos` (firma y envía Web Push; acción pública `clave`; el resto exige el secreto `x-cron-secret`; borra suscripciones caducadas).
- UI: `fichaje.js` (etiqueta «salida automática», botón «Corregir salida olvidada» para dueño/encargado, bloque «Correcciones por revisar» con Aceptar / No estoy de acuerdo) y `fichaje-avisos.js` (botón «Activar avisos» en Fichar). `index.html` carga el script nuevo.
- Service worker `sw.js` en **bbc-v68** (precachea `fichaje-avisos.js`; los manejadores `push` y `notificationclick` ya existían).

## Pruebas pasadas (solo locales)
- SQL: 43/43 sobre Postgres local (PGlite, Supabase simulado) con 010 + 019 + 020 + 021, incluida segunda ejecución, cadena de huellas, RLS y permisos.
- Edge Function: 8/8 con `web-push` simulado.
- App en Edge headless: carga sin errores de JS (sin red; solo PostHog bloqueado).

## Bloqueos antes de producción
1. **Faltan claves VAPID.** No hay ninguna en el repo. Secretos: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:`), `FICHAJE_AVISOS_SECRETO`. Si ya existe un par para la función `avisos`, usar **el mismo**.
2. **Posible conflicto con lo ya existente en producción**: `avisos.js` usa la función `avisos` y las RPC `guardar_push`, `quitar_push`, `push_activos`, y puede existir una tabla de suscripciones; nada de eso está en el repo. **Auditar en solo lectura antes de aplicar el 021** (¿existe `public.push_suscripciones`?, ¿qué guarda `guardar_push`?). El 021 aborta si hay una tabla con ese nombre que no sea la suya.
3. **Requisitos**: extensiones `pg_cron`, `pg_net` y Vault. Sin ellas los `cron` se saltan con un aviso y nada corre solo. En Vault, secretos `fichaje_avisos_url` (URL de la función) y `fichaje_avisos_secreto` (igual que `FICHAJE_AVISOS_SECRETO`).
4. **Sin probar** contra el Supabase de pruebas ni con un push real ni con sesión real en el navegador.
5. El 019 (`es_encargado`) tampoco está aplicado; el 020 lo exige.

## Decisiones de diseño por validar
- La salida automática se registra a la **hora de fin del turno**, no a fin + 30 min (para no regalar minutos).
- **Sin turno asignado no se cierra nada** (se corrige a mano).
- Una corrección de salida **solo vale cuando la persona la acepta**, porque el registro es inalterable; hasta entonces sigue valiendo la salida automática. Si dirección corrige a un empleado, este debe aceptar desde «Mis horas».
- Constantes (pausa 15 min, descanso 4 h, tolerancia 30 min, aviso 10 min) son parámetros de las funciones SQL.

## Orden de despliegue (cuando se apruebe)
1. Probar todo primero en el Supabase de **pruebas**.
2. **SQL**: 019 (si falta) → 020 → 021, a mano en el SQL Editor. Antes del 021, la auditoría de solo lectura del punto 2.
3. **Edge Function**: secretos VAPID y de cron; `supabase functions deploy fichaje-avisos --no-verify-jwt` con `funcion-fichaje-avisos.ts`; después los dos secretos en Vault.
4. **Código** (SW bbc-v68 incluido): publicar en último lugar, para que la app no llame a RPC inexistentes.

## Riesgos
- El cierre automático escribe en un registro legal: revisar con calma la hora registrada y la tolerancia.
- Avisos at-most-once: se marcan como enviados antes del envío; un fallo de red pierde ese aviso.
- Un mismo móvil con avisos de Turnos y de fichaje comparte suscripción; si la clave VAPID difiere, la suscripción falla.
