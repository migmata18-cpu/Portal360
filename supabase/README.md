# Base de datos de Portal360 (Supabase)

Esta carpeta contiene la base de datos de la fase 3. **Ya se ejecutó en el proyecto remoto**
(archivos 00 a 09; las 15 comprobaciones de `09_verificacion.sql` dieron «OK»). No se vuelven a ejecutar
los archivos de instalación. La aplicación publicada sigue funcionando en modo demostración, sin
depender todavía de Supabase (eso será la fase 4).

## Qué contiene

| Archivo | Qué hace |
|---|---|
| `00_revision_previa.sql` | **Solo lectura.** Revisa el estado del proyecto remoto antes de ejecutar nada. |
| `01_estructura.sql` | Tipos, esquema `privado` y las 52 tablas con sus relaciones. |
| `02_restricciones_indices.sql` | Reglas que la base nunca deja romper (mínimos de la LOTTT, sin solapes, sin duplicados, sin autoaprobaciones) e índices. |
| `03_funciones.sql` | Ayudas internas y protecciones automáticas: historial de solo inserción, cálculos congelados, auditoría, supervisión sin ciclos, vínculo de cuentas por correo (solo con el correo confirmado). |
| `04_operaciones.sql` | 46 operaciones transaccionales (aprobar, validar, evaluar, calcular, pagar…). Bloquean filas y validan permisos dentro de la base. |
| `05_seguridad.sql` | Permisos y 104 políticas RLS: todo denegado salvo lo concedido; sin acceso anónimo. |
| `06_storage.sql` | 4 buckets privados (5 MB; PDF, JPG o PNG) y 8 políticas por titular, supervisor y RR. HH. |
| `07_datos_demo.sql` | Datos ficticios del modo demostración (12 empleados). **Generado**: `npm run semilla:sql`. |
| `08_usuarios_demo.sql` | Vincula las 4 cuentas de prueba con sus fichas. No crea usuarios ni contraseñas. |
| `09_verificacion.sql` | **Solo lectura.** 15 comprobaciones finales; todas deben decir «OK». |
| `pruebas/` | Pruebas automáticas con PostgreSQL local (PGlite): `npm run test:sql`. `concurrencia.mjs`: operaciones simultáneas reales con un PostgreSQL 17 local temporal. |
| `REVISION.md` | Revisión de seguridad previa a la ejecución remota, riesgos y dependencias de Edge Functions. |
| `PRUEBAS_REALES.md` | Procedimiento para probar en Supabase la concurrencia, Auth, la API y Storage. |
| `remoto/` | Respaldo, script de pruebas reales (`pruebas-reales.mjs`) y restauración de los datos de demostración. |
| `DIAGRAMA.md` | Diagrama de relaciones de las 52 tablas. |
| `10_fase4_acceso.sql` | **Fase 4 (instalada en remoto).** Acceso desactivable, invitaciones, separación estricta y funciones de cuenta. |
| `11_verificacion_fase4.sql` | **Solo lectura.** 18 comprobaciones de la migración 10 (la 18 se puede repetir para revisar que Auth coincide con la base). |
| `12_fase5_integracion.sql` | **Fase 5 (sin ejecutar).** Guardado atómico de configuración, plantillas, matrices y planes; reasignar evaluador; evidencia por indicador. No modifica datos. |
| `13_verificacion_fase5.sql` | **Solo lectura.** 8 comprobaciones de la migración 12. |
| `respaldo-fase5/12_revertir_fase5.sql` | Deshace la migración 12 sin borrar datos (solo si hiciera falta). |
| `functions/motor-calculo/` | **Fase 5 (sin publicar).** Edge Function que calcula y registra los montos definitivos de bonos y las estimaciones vacacionales. |
| `respaldo-fase4/` | Respaldo de estructura y datos **antes** de la migración 10, reversión a la fase 3 y restauración de datos (`docs/respaldo-fase4.md`). |
| `functions/gestionar-acceso/` | Edge Function: invitar, reenviar, desactivar, reactivar y sincronizar con Auth (servidor). |
| `plantillas-correo/` | Correos de invitación y recuperación en español para Supabase Auth. |

Configuración de la fase 4 paso a paso: `docs/fase4-configuracion.md`.

## Requisitos

- Un proyecto de Supabase **vacío** (sin las tablas del stash ni otras con los mismos nombres).
  Si ya se ejecutó algo antes, revísalo primero en *Table Editor* y avisa antes de continuar.
- Acceso al panel de Supabase con permiso para usar el *SQL Editor*.
- Nada más: no se necesitan claves secretas ni la contraseña de la base de datos.

## Orden de ejecución (cuando se autorice)

El *SQL Editor* de Supabase muestra solo el resultado de la última consulta de cada ejecución; por eso
`00` y `09` devuelven una sola tabla con una fila por comprobación.

1. **Revisión previa.** En Supabase → **SQL Editor** → *New query*, pegar y ejecutar
   `00_revision_previa.sql`. Si alguna fila dice «REVISAR», detente y comparte el resultado.
2. **Cerrar el registro público.** En **Authentication → Sign In / Providers**, desactivar
   *Allow new users to sign up* (las cuentas las creará RR. HH.; ver `docs/diseno-invitaciones.md`).
3. **Estructura y datos.** Pegar y ejecutar **uno por uno**, en orden: `01`, `02`, `03`, `04`, `05`,
   `06`, `07`. Cada archivo es una transacción: si algo falla, no queda nada a medias. Cada uno debe
   terminar con «Success. No rows returned».
4. **Cuentas.** En **Authentication → Users → Add user → Create new user**, crear las 4 cuentas con
   *Auto Confirm User* marcado y una contraseña que solo tú conozcas (no la escribas en GitHub ni en el chat):
   - `luis.fernandez@portal360.example` (trabajador)
   - `jose.paredes@portal360.example` (supervisor)
   - `valeria.rojas@portal360.example` (RR. HH.)
   - `martin.salazar@portal360.example` (segunda cuenta de RR. HH.)
5. Ejecutar `08_usuarios_demo.sql`: las cuatro filas deben decir «Vinculada». Si una dice «FALTA
   confirmar el correo», bórrala en *Users* y créala de nuevo con *Auto Confirm User*.
6. Ejecutar `09_verificacion.sql`: las 15 filas deben decir «OK».
7. (Opcional) Seguir `PRUEBAS_REALES.md`: respaldo, pruebas reales y restauración de los datos de demostración.

El rol de cada cuenta lo define su ficha en `empleados`, no la cuenta: nadie puede darse
permisos al registrarse.

## Recuperación

- **Un archivo falló**: no se aplicó nada de ese archivo. Corrige la causa (normalmente, un
  archivo anterior sin ejecutar) y vuelve a ejecutarlo.
- **Volver a empezar**: lo más seguro es crear un proyecto de Supabase nuevo (o pausar y
  restaurar el actual desde *Database → Backups*, si el plan lo permite) y ejecutar los archivos
  desde el paso 1. No borres tablas a mano: el orden de dependencias es largo y es fácil dejar
  políticas o triggers sueltos.
- **Los datos de demostración ya están cargados**: `07` se niega a ejecutarse dos veces para no
  duplicar registros.
- **Archivos originales del stash**: siguen intactos en *Stashed Changes* de GitHub Desktop y hay
  una copia local en `respaldos/stash-sql-original/` (no se sube a GitHub). No apliques el stash
  sobre esta carpeta: tiene un `README.md` con el mismo nombre y produciría un conflicto.

## Decisiones de seguridad

- **Identidad**: cada operación obtiene a la persona de `auth.uid()` (la sesión de Supabase Auth);
  nunca de un dato enviado por el navegador.
- **Datos sensibles separados por fila**: el contenido de la evaluación, el detalle de las tareas
  de inducción y los motivos de las extensiones están en tablas propias para que el supervisor
  vea el avance sin ver lo privado.
- **Cálculos de bonos y vacaciones**: solo los registra `service_role` (una Edge Function de la
  fase 5 que reutilizará `src/dominio`). La base vuelve a validar topes, estados, duplicados y
  separación de funciones. La puntuación de las evaluaciones la calcula la propia base.
- **Historial**: eventos, envíos, ajustes, salarios, tasas y versiones solo admiten inserciones;
  ni el propietario de la base puede editarlos sin desactivar los triggers.
- **Archivos**: solo enlaces firmados temporales; ningún bucket es público; no se reemplazan ni
  se borran desde la aplicación.

## Pruebas

```bash
npm run test:sql      # 43 pruebas de seguridad y reglas transaccionales (PostgreSQL local)
npm run semilla:sql   # regenera 07_datos_demo.sql desde los datos de demostración
```

Requieren un proyecto real de Supabase (no se pueden reproducir en PGlite):

- Concurrencia real entre dos sesiones simultáneas (PGlite tiene una sola conexión; se probó la
  secuencia y los bloqueos `FOR UPDATE` están en cada operación).
- Límites de tamaño y tipo de archivo y enlaces firmados de Storage (los aplica el servidor de Storage).
- El trigger sobre `auth.users` con el esquema real de Supabase Auth.
- El acceso a través de la API (PostgREST) con los JWT reales de cada cuenta.
