-- =====================================================================
-- 018 · Vídeos en los registros de limpieza (APPCC)
-- NO APLICADO: revisar y ejecutar a mano en el SQL Editor solo con el visto bueno del dueño.
-- Se puede ejecutar más de una vez. Solo toca el cajón «limpieza».
--   - Si el cajón limita los tipos de archivo, añade los de vídeo que sube un móvil.
--   - Si limita el tamaño por archivo, lo sube a 40 MB (el tope de la app).
-- Comprobar antes lo que hay:  select id, file_size_limit, allowed_mime_types from storage.buckets where id = 'limpieza';
-- =====================================================================
update storage.buckets
set allowed_mime_types = (
      select array_agg(distinct t)
      from unnest(allowed_mime_types || array['video/mp4','video/quicktime','video/webm','video/3gpp']) as t
    )
where id = 'limpieza' and allowed_mime_types is not null;

update storage.buckets
set file_size_limit = 41943040
where id = 'limpieza' and file_size_limit is not null and file_size_limit < 41943040;
