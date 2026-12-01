-- =====================================================================
-- Portal360 | 06 de 09: almacenamiento privado de documentos (Supabase Storage)
-- Ejecutar después de 05_seguridad.sql.
--
-- * Cuatro buckets PRIVADOS: ningún archivo tiene enlace público.
-- * Máximo 5 MB por archivo; solo PDF, JPG y PNG (Supabase lo aplica al subir).
-- * Ruta obligatoria: {id del empleado titular}/{nombre único}. Ej.: 3f2a…/permiso-2026-05.pdf
-- * Para ver un archivo, la aplicación pide un enlace firmado temporal (createSignedUrl);
--   Storage solo lo entrega si las políticas de abajo lo permiten.
-- * Nadie reemplaza ni borra archivos desde la aplicación: forman parte del historial.
-- =====================================================================
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('soportes-permisos', 'soportes-permisos', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png']),
  ('evidencias-induccion', 'evidencias-induccion', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png']),
  ('evidencias-desempeno', 'evidencias-desempeno', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png']),
  ('documentos-reconocimientos', 'documentos-reconocimientos', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Titular del archivo según la primera carpeta de su ruta (NULL si la ruta no es válida).
create function privado.carpeta_empleado(p_nombre text) returns uuid
language plpgsql immutable set search_path = '' as $$
declare v text := split_part(coalesce(p_nombre, ''), '/', 1);
begin
  if v !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or p_nombre !~ '^[^/]+/[^/]+$' or p_nombre ~ '\.\.' then return null; end if;
  return v::uuid;
end $$;

-- Evidencias de inducción: el supervisor solo ve las no restringidas y las que él mismo aportó.
create function privado.supervisor_ve_evidencia_induccion(p_nombre text) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.es_supervisor_de(privado.carpeta_empleado(p_nombre)) and (
    exists (select 1 from public.ruta_tarea_detalle d join public.ruta_tareas t on t.id = d.tarea_id where d.ruta_archivo = p_nombre and not t.restringida)
    or exists (select 1 from public.tarea_observaciones o where o.ruta_archivo = p_nombre and o.actor_id = privado.yo()))
$$;

create function privado.propuso_con_documento(p_nombre text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.distinciones where ruta_evidencia = p_nombre and propuesto_por = privado.yo())
$$;

grant execute on function privado.carpeta_empleado(text), privado.supervisor_ve_evidencia_induccion(text), privado.propuso_con_documento(text) to authenticated;

-- ---------- Lectura (también controla la emisión de enlaces firmados) ----------
create policy "Portal360: soportes de permisos" on storage.objects for select to authenticated using (
  bucket_id = 'soportes-permisos'
  and (privado.carpeta_empleado(name) = (select privado.yo()) or (select privado.es_rrhh())));

create policy "Portal360: evidencias de inducción" on storage.objects for select to authenticated using (
  bucket_id = 'evidencias-induccion'
  and (privado.carpeta_empleado(name) = (select privado.yo()) or (select privado.es_rrhh()) or privado.supervisor_ve_evidencia_induccion(name)));

create policy "Portal360: evidencias de desempeño" on storage.objects for select to authenticated using (
  bucket_id = 'evidencias-desempeno'
  and (privado.carpeta_empleado(name) = (select privado.yo()) or (select privado.es_rrhh()) or privado.es_supervisor_de(privado.carpeta_empleado(name))));

create policy "Portal360: documentos de reconocimientos" on storage.objects for select to authenticated using (
  bucket_id = 'documentos-reconocimientos'
  and (privado.carpeta_empleado(name) = (select privado.yo()) or (select privado.es_rrhh()) or privado.propuso_con_documento(name)));

-- ---------- Carga: cada quien sube solo a la carpeta que le corresponde ----------
create policy "Portal360: cargar soportes propios" on storage.objects for insert to authenticated with check (
  bucket_id = 'soportes-permisos' and privado.carpeta_empleado(name) = (select privado.yo()));

create policy "Portal360: cargar evidencias de inducción" on storage.objects for insert to authenticated with check (
  bucket_id = 'evidencias-induccion'
  and (privado.carpeta_empleado(name) = (select privado.yo()) or privado.es_supervisor_de(privado.carpeta_empleado(name))));

create policy "Portal360: cargar evidencias de desempeño" on storage.objects for insert to authenticated with check (
  bucket_id = 'evidencias-desempeno' and privado.carpeta_empleado(name) is not null
  and (privado.carpeta_empleado(name) = (select privado.yo()) or (select privado.es_rrhh()) or privado.es_supervisor_de(privado.carpeta_empleado(name))));

-- Los documentos de un reconocimiento los aporta quien lo propone (supervisor o RR. HH.), nunca la persona reconocida.
create policy "Portal360: cargar documentos de reconocimientos" on storage.objects for insert to authenticated with check (
  bucket_id = 'documentos-reconocimientos' and privado.carpeta_empleado(name) is distinct from (select privado.yo())
  and privado.carpeta_empleado(name) is not null
  and ((select privado.es_rrhh()) or privado.es_supervisor_de(privado.carpeta_empleado(name))));

-- Sin políticas de UPDATE ni DELETE: los archivos no se reemplazan ni se borran desde la aplicación.

commit;
