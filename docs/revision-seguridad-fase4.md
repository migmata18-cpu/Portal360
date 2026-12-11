# Revisión de seguridad de la fase 4 (antes de instalarla en Supabase)

Revisa `supabase/10_fase4_acceso.sql`, `11_verificacion_fase4.sql` y la Edge Function `gestionar-acceso`.
Todo se comprobó **en local y con datos ficticios**: nada se ejecutó en Supabase remoto.

## Resumen

| # | Qué se revisó | Resultado inicial | Corrección | Prueba |
|---|---|---|---|---|
| 1 | No quedarse sin administradores | **Fallaba** con operaciones simultáneas: 4 de 4 cruces dejaban 0 personas de RR. HH. | Candado común + trigger `empleados_conservar_rrhh` | Concurrencia real 4/4 y PGlite |
| 2 | Invitaciones vencidas, revocadas o reemplazadas | **Débil**: el vínculo no miraba la invitación ni el acceso | La cuenta solo se vincula con una invitación vigente | PGlite (6 pruebas) |
| 3 | Dos invitaciones simultáneas | **Fallaba**: se enviaban 2 correos y no quedaba ninguna invitación registrada | Se reserva la invitación antes de enviar el correo; estado «Fallida» | Concurrencia real y PGlite |
| 4 | Fallo de Supabase Auth al desactivar o reactivar | Seguro para los datos, pero sin forma de reintentar | Acción «sincronizar», botón «Reintentar en Supabase Auth» y fila 18 de la verificación | Edge Function (simulada) y PGlite |
| 5 | Políticas de la fase 3 con acceso desactivado | **Correcto** | — | PGlite: 54 tablas, Storage y más de 30 funciones |
| 6 | Secretos en los 4 commits | **Limpio** | — | Búsqueda de patrones y archivos |
| 7 | Respaldo y recuperación | No existía para la fase 4 | `supabase/respaldo-fase4/` y [respaldo-fase4.md](respaldo-fase4.md) | PGlite y PostgreSQL 17 real |

## 1. Siempre queda una persona de RR. HH. con acceso

**Problema.** Paso a paso nunca ocurría, porque nadie puede actuar sobre sí mismo. Pero con dos
operaciones a la vez, cada administrador pasaba la comprobación antes de que la otra terminara.
Le pasó a las 4 vías probadas:

- `acceso_cambiar` (Edge Function);
- `cambiar_rol` y `actualizar_empleado` (fase 3);
- cambios directos desde el SQL Editor.

**Corrección:**
- `privado.bloquear_accesos()`: un candado de transacción. Toda operación que pueda quitar el acceso o
  el rol lo toma **antes** de comprobar quién actúa. Así, la segunda operación espera, ve que su autora
  ya no tiene acceso y se rechaza.
- Trigger `empleados_conservar_rrhh`: impide por cualquier vía, incluidos el SQL Editor y borrar la
  cuenta en *Authentication*, que deje de existir una persona de RR. HH. con ficha activa, acceso
  activo y cuenta vinculada.
- `for no key update` en lugar de `for update`, para evitar bloqueos mutuos con las claves foráneas.

## 2 y 3. Invitaciones

**Problemas:**
- El trigger de vínculo de la fase 3 enlazaba cualquier cuenta con correo confirmado, aunque la invitación
  estuviera vencida, revocada o reemplazada, o el acceso desactivado.
- Además, la invitación se registraba **después** de enviar el correo. Dos envíos simultáneos pasaban
  los dos, y el segundo registro chocaba con el índice único.

**Corrección:**
- `vincular_usuario` vincula **solo** si existe una invitación «Enviada», sin vencer, para ese correo,
  con la ficha y el acceso activos. Si no, la cuenta queda «sin ficha» y Portal360 no la deja entrar.
- El vínculo también se revisa al iniciar sesión (`last_sign_in_at`). Así, quien ya tenía cuenta en Auth
  se vincula al recibir una invitación nueva.
- `acceso_preparar_invitacion` toma el candado, bloquea la ficha, cierra la anterior y **reserva** la
  nueva antes de que se envíe el correo. Si el envío falla, `acceso_anular_invitacion` la deja «Fallida».
- Si Auth responde que el correo ya tiene una cuenta (por ejemplo, porque abrió un enlace viejo), la
  Edge Function le envía un enlace para crear su contraseña. La reserva lo vincula al entrar.

## 4. Si Supabase Auth falla

El orden es **primero la base, después Auth**:

| Falla al… | Qué pasa | Cómo se corrige |
|---|---|---|
| Desactivar | La base ya bloquea todos los datos al instante. | El botón **Reintentar en Supabase Auth** (`sincronizar`) aplica en Auth lo que dice la base. |
| Reactivar | La cuenta sigue bloqueada en Auth: no puede entrar, que es lo seguro. | El mismo botón. |

`sincronizar` se puede repetir sin efectos secundarios. Para comprobarlo en cualquier momento, la fila 18
de `11_verificacion_fase4.sql` cuenta las cuentas cuyo bloqueo en Auth no coincide con la base.

## 5. Fase 3 y acceso desactivado

- Ninguna política usa `auth.uid()` directamente; todas pasan por `yo()`, `es_rrhh()` y
  `es_supervisor_de()`, que exigen `acceso_activo`.
- Las únicas funciones que leen `auth.uid()` son esas tres, `mi_cuenta` y tres que solo registran o
  bloquean (`proteger_empleado`, `auditar` y `carga_administrativa`).
- Se probó con un trabajador, un supervisor y un administrador desactivados:
  - las 54 tablas y Storage les devuelven 0 filas, y no pueden subir archivos;
  - todas las funciones que la aplicación puede llamar los rechazan o no devuelven datos, salvo
    `mi_cuenta`, que solo dice «desactivada».

## 6. Los 4 commits pendientes

Se revisaron los 4 commits, de `cae9da1` a `4d30827`, frente a `origin/desarrollo`:
- **Sin secretos:** no hay claves `sb_secret_`, JWT reales, `service_role`, contraseñas, claves privadas
  ni direcciones reales de proyectos.
- **Solo hay valores de ejemplo:** `sb_publishable_REEMPLAZAR` en `.env.example` y un JWT falso que
  construye una prueba.
- **Sin archivos sensibles:** ni PNG, ni `.env`, ni respaldos. Las dos capturas de `supabase/remoto/` y
  la carpeta `respaldos/` están excluidas en `.gitignore`.
- **Autor:** la dirección `noreply` de GitHub.

## Cómo repetir las pruebas

```bash
npm run test:sql
```

La prueba de concurrencia real necesita un PostgreSQL 17 local y temporal, que se descarga de npm y
no se guarda en el proyecto:

```bash
npm install --no-save embedded-postgres@17.12.0-beta.19 pg@8
```

```bash
node supabase/pruebas/concurrencia.mjs
```

## Lo que solo se puede comprobar en Supabase real

Estas reglas se probaron con dobles de prueba, porque dependen de cómo responde Supabase Auth:
- Al reenviar una invitación a una cuenta sin confirmar, el enlace anterior deja de valer.
- Al invitar un correo que ya tiene una cuenta confirmada, Auth responde `email_exists`.
- Una cuenta bloqueada (`ban_duration`) no puede iniciar sesión ni renovar su sesión.
- Abrir un enlace de recuperación actualiza `last_sign_in_at`.

Se verán en la primera prueba real (paso 6 de [fase4-configuracion.md](fase4-configuracion.md)).
