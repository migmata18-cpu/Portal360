# Revisión final antes de ejecutar en Supabase

Revisión de los archivos `00` a `09`, hecha sobre PostgreSQL 17 local (PGlite) con una emulación de
Supabase. Las comprobaciones que dependen del servidor real están en `PRUEBAS_REALES.md`.

## 1. Orden de ejecución

| Paso | Archivo | Depende de | Tipo |
|---|---|---|---|
| 0 | `00_revision_previa.sql` | nada | Solo lectura |
| 1 | `01_estructura.sql` | proyecto vacío | Transacción |
| 2 | `02_restricciones_indices.sql` | 01 | Transacción |
| 3 | `03_funciones.sql` | 01–02 | Transacción |
| 4 | `04_operaciones.sql` | 03 (ayudas de identidad y calendario) | Transacción |
| 5 | `05_seguridad.sql` | 04 (concede permisos a sus funciones) | Transacción |
| 6 | `06_storage.sql` | 05 (usa las ayudas de visibilidad) | Transacción |
| 7 | `07_datos_demo.sql` | 01–06 (activa protecciones durante la carga) | Transacción |
| — | Crear las 4 cuentas en *Authentication* | 07 | Panel |
| 8 | `08_usuarios_demo.sql` | 07 y cuentas creadas | Transacción |
| 9 | `09_verificacion.sql` | todo lo anterior | Solo lectura |

Las pruebas automáticas cargan los archivos exactamente en este orden; si un archivo dependiera de uno
posterior, la carga fallaría.

## 2. Permisos efectivos

- **Visitantes sin sesión (`anon`)**: ningún permiso sobre tablas ni funciones (comprobaciones 3 y 4 de `09`).
- **Vistas**: no hay vistas. Lo que antes requería una vista con datos recortados se resuelve con
  funciones que solo devuelven columnas permitidas (`directorio`, `ausencias_visibles`, `bonos_equipo`).
- **Escritura directa** (`authenticated`): solo 19 tablas de catálogo o de borradores, y siempre con una
  política que exige RR. HH. (o supervisor directo, en objetivos individuales). Ninguna tabla con salarios,
  bonos, pagos, documentos, solicitudes, evaluaciones, historial o auditoría admite escritura directa:
  todo pasa por funciones que validan. La lista exacta se verifica en una prueba automática.
- **Lectura**: 104 políticas RLS. Resumen:

| Información | Titular | Supervisor directo | RR. HH. |
|---|---|---|---|
| Ficha del empleado | Sí | Su equipo | Todas |
| Salarios, condiciones, estimaciones vacacionales | Sí | **No** | Sí |
| Solicitudes y soportes (incluye médicos) | Sí | **No** (solo ausencias sin motivo ni tipo) | Sí |
| Montos de bonos y ajustes de pago | Sí | **No** (solo estado, con `bonos_equipo()`) | Sí |
| Contenido de la evaluación | Al validarse | Si es el evaluador | Sí |
| Tareas de inducción restringidas y motivos de extensión | Sí | **No** | Sí |
| Auditoría | No | No | Solo lectura |

## 3. Funciones SECURITY DEFINER

- **97 funciones** en total (47 en `public`, 50 en `privado`); todas tienen `search_path` vacío y usan
  nombres completos (`public.tabla`), lo que impide suplantar tablas o funciones.
- **`public`**: las 47 validan la identidad con `auth.uid()` dentro de la función. 45 las puede llamar
  una sesión; `registrar_calculo_bono` y `registrar_estimacion_vacacional` solo `service_role`.
- **`privado`**: no está expuesto en la API. Una sesión solo puede ejecutar 18 funciones de lectura que
  usan las políticas (`yo`, `es_rrhh`, `ve_empleado`…). Las que escriben (`evento`,
  `otorgar_reconocimientos`, `auditar`, `vincular_usuario`) no son ejecutables desde la aplicación.
- PostgreSQL concede por defecto la ejecución de toda función nueva a `PUBLIC`; `05` lo desactiva y
  vuelve a revocar al final. La comprobación 4 de `09` lo confirma.

## 4. Puntos revisados especialmente

| Tema | Cómo se protege | Prueba |
|---|---|---|
| Autoelevación de rol | Sin permiso de `update` en `empleados`; `cambiar_rol` prohíbe la propia cuenta; trigger de defensa en profundidad | Sí |
| Privacidad salarial | Tablas de compensación: titular y RR. HH.; ninguna función devuelve montos al supervisor | Sí |
| Documentos médicos | Tabla `soportes` y bucket `soportes-permisos`: titular y RR. HH.; eventos marcados como privados | Sí |
| Separación de funciones | `avanzar_bono` bloquea la fila (`FOR UPDATE`) y exige otra persona de RR. HH. para aprobar | Sí (secuencial) |
| Pagos duplicados | Pago solo desde «Aprobado» con la fila bloqueada; bono vacacional único por período (índice único) | Sí |
| Ajustes | Se agregan en `ajustes_pago`; el bono pagado no cambia ni se borra | Sí |
| Auditoría | Sin permisos de escritura; trigger impide cambios incluso al propietario | Sí |
| Vínculo de cuentas | **Corregido en esta revisión**: solo con correo confirmado y ficha activa | Sí |

### Corrección aplicada en esta revisión

El vínculo automático entre una cuenta nueva y su ficha usaba solo el correo. Supabase crea la cuenta
antes de que el correo se confirme, así que, con el registro público activo, alguien podía registrarse
con el correo de otra persona (por ejemplo, de RR. HH.) y quedar vinculado a su ficha. Ahora el vínculo
exige `email_confirmed_at` y una ficha activa, también en `08`. Hay una prueba que falla si se quita.

## 5. Operaciones que dependen de Edge Functions (aún no implementadas)

| Operación | Por qué no se hace desde el navegador | Edge Function prevista |
|---|---|---|
| Cálculo definitivo de bonos (`registrar_calculo_bono`) | El monto no puede venir del navegador | `calcular-bono` (reutiliza `src/dominio/bonos.ts`) |
| Estimación vacacional revisada (`registrar_estimacion_vacacional`) | Igual: el monto lo calcula el servidor | `estimar-vacaciones` (reutiliza `src/dominio/vacaciones.ts`) |
| Invitar empleados | Requiere `service_role` (`auth.admin.inviteUserByEmail`) | `invitar-empleado` (fase 4) |
| Bloquear el acceso al desactivar a alguien | Requiere la API administrativa de Auth | `desactivar-cuenta` (fase 4) |

Mientras no existan, la base de datos ya impide que se registren montos, duplicados o pagos fuera de las
reglas; simplemente esas acciones no estarán disponibles.

## 6. Riesgos pendientes

1. **Registro público de cuentas**: debe desactivarse en *Authentication → Sign In / Providers →
   Allow new users to sign up* antes de crear cuentas. Aunque el vínculo ya exige correo confirmado,
   no hay motivo para permitir registros abiertos.
2. **Separación de funciones con dos personas de RR. HH.**: si una desactiva a la otra, vuelve a ser la
   única y puede aprobar lo que calculó (queda anotado en el historial). Recomendación: activar
   `separacion_estricta` en la configuración del entorno real.
3. **Concurrencia real, Storage y API**: probados solo en local; ver `PRUEBAS_REALES.md`.
4. **Correo**: el servidor de correo incluido en Supabase solo envía a miembros del equipo del proyecto
   y con límites bajos; las invitaciones reales necesitarán un SMTP propio (fase 4).
5. **Trigger sobre `auth.users`**: se prueba en local con una tabla emulada; si Supabase rechazara la
   creación de cuentas («Database error saving new user»), se revisa ese trigger antes de seguir.
