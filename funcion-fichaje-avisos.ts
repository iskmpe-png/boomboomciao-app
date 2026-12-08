// @ts-nocheck
// Boom Boom Ciao · función "fichaje-avisos" (Supabase Edge Function)
// Envía los avisos de fichaje al móvil (Web Push). Los AVISOS los decide la base de datos (script 021):
// pg_cron llama aquí cada minuto SOLO cuando hay algo que enviar, con la lista de envíos ya resuelta.
// Esta función solo los firma y los manda, y borra las suscripciones que el móvil ya no acepta.
//
// Despliegue (el código NO lleva ninguna clave; todo va en secretos de Supabase, ver LEEME-fichaje-avisos.md):
//   supabase functions deploy fichaje-avisos --no-verify-jwt
//   (sin verificación de JWT porque la llama pg_cron con un secreto propio y la acción «clave» es pública)
// Secretos necesarios:
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY   par VAPID (si ya existe uno para la función «avisos», usa EL MISMO)
//   VAPID_SUBJECT                         «mailto:correo@dominio» de contacto, lo pide el estándar
//   FICHAJE_AVISOS_SECRETO                secreto compartido con pg_cron (el mismo que se guarda en Vault)
//   SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase solos en las Edge Functions.
import webpush from "npm:web-push@3.6.7";

const PUB = Deno.env.get("VAPID_PUBLIC_KEY") || "";
const PRIV = Deno.env.get("VAPID_PRIVATE_KEY") || "";
const SUJETO = Deno.env.get("VAPID_SUBJECT") || "";
const SECRETO = Deno.env.get("FICHAJE_AVISOS_SECRETO") || "";
const SB_URL = Deno.env.get("SUPABASE_URL") || "";
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// Comparación de texto en tiempo constante (no se filtra el secreto por el tiempo de respuesta)
const igual = (a, b) => {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
};

let listo = false;
const preparar = () => {
  if (listo) return true;
  if (!PUB || !PRIV || !/^mailto:|^https:/.test(SUJETO)) return false;
  webpush.setVapidDetails(SUJETO, PUB, PRIV);
  listo = true;
  return true;
};

const olvidar = (id) =>
  fetch(`${SB_URL}/rest/v1/push_suscripciones?id=eq.${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` },
  }).catch(() => {});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405);
  let cuerpo = {};
  try {
    cuerpo = await req.json();
  } catch (_) {
    return json({ error: "Cuerpo no válido" }, 400);
  }

  // La llave pública no es secreta: el navegador la necesita para apuntarse
  if (cuerpo.accion === "clave") {
    if (!PUB) return json({ error: "Falta el secreto VAPID_PUBLIC_KEY" }, 500);
    return json({ clave: PUB });
  }

  if (!igual(req.headers.get("x-cron-secret") || "", SECRETO)) return json({ error: "No autorizado" }, 401);
  if (!preparar()) return json({ error: "Faltan los secretos VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY o VAPID_SUBJECT" }, 500);
  const envios = Array.isArray(cuerpo.envios) ? cuerpo.envios.slice(0, 500) : [];

  let enviados = 0, caducados = 0, errores = 0;
  for (let i = 0; i < envios.length; i += 10) {
    await Promise.all(
      envios.slice(i, i + 10).map(async (e) => {
        if (typeof e.endpoint !== "string" || !e.endpoint.startsWith("https://") || !e.p256dh || !e.auth) {
          errores++;
          return;
        }
        const carga = JSON.stringify({
          titulo: String(e.titulo || "Boom Boom Ciao").slice(0, 100),
          cuerpo: String(e.cuerpo || "").slice(0, 300),
          clave: String(e.clave || "").slice(0, 100),
          url: typeof e.url === "string" && e.url.startsWith("#") ? e.url.slice(0, 100) : "",
        });
        try {
          await webpush.sendNotification({ endpoint: e.endpoint, keys: { p256dh: e.p256dh, auth: e.auth } }, carga, {
            TTL: 600, // un aviso de fichaje que no llega en 10 minutos ya no sirve
            urgency: "high",
          });
          enviados++;
        } catch (er) {
          if (er && (er.statusCode === 404 || er.statusCode === 410)) {
            caducados++;
            if (e.id) await olvidar(e.id);
          } else errores++;
        }
      }),
    );
  }
  return json({ enviados, caducados, errores });
});
