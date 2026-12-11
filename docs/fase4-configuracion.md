# Fase 4: configurar la autenticación real (Supabase y Netlify)

Guía paso a paso para principiantes. **Nada de esto se ha ejecutado todavía en Supabase ni en Netlify**:
cada paso lo haces tú, cuando decidas, desde los paneles web. No hace falta escribir contraseñas ni
claves secretas en el código, en GitHub ni en el chat.

> Regla de oro: la clave **publicable** (`sb_publishable_…`) puede ir en Netlify. La clave **secreta**
> (`sb_secret_…`) o `service_role` **nunca** va en Netlify ni en el código. Si alguna vez la pegas por
> error en una variable `VITE_…`, la compilación se detiene sola (lo comprueba `vite.config.ts`).

## Cómo encajan las piezas

| Pieza | Dónde vive | Qué hace |
|---|---|---|
| Demostración pública | Netlify (sitio actual) | Datos ficticios locales. No se conecta a Supabase. **No cambia.** |
| Portal360 autenticado | Netlify (un **segundo** sitio) | Inicio de sesión real con Supabase Auth. |
| Migración 10 | Supabase → SQL Editor | Acceso desactivable, invitaciones, separación estricta y funciones de cuenta. |
| Edge Function `gestionar-acceso` | Supabase → Edge Functions | Invita, reenvía, desactiva y reactiva cuentas con permisos de servidor. |
| SMTP | Un proveedor de correo | Envía las invitaciones y los enlaces de recuperación. |

---

## Paso 1. Respaldo y migración 10 (necesita tu autorización)

1. Entra a <https://supabase.com/dashboard> y abre tu proyecto de Portal360.
2. **Primero el respaldo.** Menú izquierdo → **SQL Editor** → **New query** → pega
   `supabase/respaldo-fase4/1_respaldo.sql` → **Run**. Debe mostrar 52 tablas con sus filas.
   Detalles, y cómo volver atrás si hiciera falta: [respaldo-fase4.md](respaldo-fase4.md).
3. Nueva consulta → abre en tu computadora `supabase/10_fase4_acceso.sql`, copia **todo** el contenido y pégalo.
4. Pulsa **Run**. Supabase avisará de «operaciones destructivas» por un `drop policy` y un `drop trigger`:
   es esperado (reemplazan una política y el trigger de vínculo por versiones más estrictas). Confirma.
5. Debe terminar con «Success. No rows returned». Si da error, **no repitas**: no se aplicó nada
   (es una sola transacción). Copia el mensaje y compártelo.
6. Nueva consulta → pega `supabase/11_verificacion_fase4.sql` → **Run**. Las 18 filas deben decir «OK».

> No vuelvas a ejecutar los archivos 01 a 09.

## Paso 2. Ajustes de Authentication

En Supabase → **Authentication**:

1. **Sign In / Providers → Email**
   - *Allow new users to sign up*: **desactivado** (nadie se registra solo).
   - *Confirm email*: **activado**.
   - *Email OTP Expiration*: `86400` segundos (24 horas). Debe ser **igual** a `PORTAL360_HORAS_INVITACION`
     (paso 4): la base solo vincula una cuenta si su invitación sigue vigente, así que un enlace que Auth
     aún aceptara después de esa hora no da acceso.
2. **Sign In / Providers → Password** (o *Policies*, según la versión del panel)
   - *Minimum password length*: `10`.
   - *Password requirements*: «Letters and digits» (letras y números).
3. **URL Configuration**
   - *Site URL*: la dirección del sitio autenticado, por ejemplo `https://portal360-auth.netlify.app`.
   - *Redirect URLs*: agrega **solo** estas (cambia el dominio por el tuyo):
     - `https://portal360-auth.netlify.app/activar`
     - `http://localhost:5173/activar` (solo si vas a probar en tu computadora)
4. **Emails → Templates**: copia las plantillas en español de `supabase/plantillas-correo/`
   (*Invite user* → `invitacion.html`; *Reset password* → `recuperacion.html`). Asunto sugerido en cada archivo.

## Paso 3. Configurar el correo (SMTP)

El correo incluido en Supabase solo envía a los **miembros de tu equipo en Supabase** y con un límite muy
bajo por hora. Para invitar a otras personas hace falta un SMTP propio.

1. Elige un proveedor de correo transaccional que tenga plan gratuito (por ejemplo Resend, Brevo,
   SendGrid o Mailgun). **No hace falta contratar nada para el proyecto universitario**; si un proveedor
   te pide tarjeta, elige otro o usa solo el correo incluido de Supabase.
2. En el proveedor, verifica un dominio o un remitente propio y genera una credencial SMTP.
3. En Supabase → **Authentication → Emails → SMTP Settings** → *Enable custom SMTP* y completa:
   host, puerto (normalmente 465 o 587), usuario, contraseña SMTP (la escribe **solo tú** en ese
   panel), remitente (por ejemplo `no-responder@tu-dominio`) y nombre «Portal360».
4. En **Authentication → Rate Limits** revisa el límite de correos por hora.

**Con qué correos probar.** Las 12 fichas ficticias usan el dominio reservado `@portal360.example`,
que **no recibe correos**. Para probar una invitación completa crea una ficha de prueba con **un correo
tuyo** (por ejemplo un alias de tu Gmail como `tucorreo+portal360@gmail.com`). Nunca invites a personas reales.

## Paso 4. Publicar la Edge Function `gestionar-acceso`

Necesitas la herramienta de Supabase en tu computadora (una sola vez):

```bash
brew install supabase/tap/supabase
```

Después, desde la carpeta del proyecto:

```bash
cd ~/Desktop/Portal360
```

```bash
supabase login
```

(Se abre el navegador para que autorices; no se escribe ninguna contraseña en la terminal.)

```bash
supabase link --project-ref TU_REFERENCIA_DEL_PROYECTO
```

(La referencia es la parte `abcdefgh` de `https://abcdefgh.supabase.co`; está en *Project Settings → General*.)

Configura los secretos de la función (cambia el dominio por el tuyo):

```bash
supabase secrets set PORTAL360_URL_ACTIVACION=https://portal360-auth.netlify.app/activar PORTAL360_ORIGENES=https://portal360-auth.netlify.app PORTAL360_HORAS_INVITACION=24
```

Publica la función:

```bash
supabase functions deploy gestionar-acceso
```

`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` las pone Supabase automáticamente dentro de la función:
no las configures tú. La función exige un JWT válido (opción por defecto *Verify JWT* activada).

## Paso 5. Crear el sitio autenticado en Netlify (la demostración no se toca)

1. Entra a <https://app.netlify.com> → **Add new site → Import an existing project** → GitHub →
   `migmata18-cpu/Portal360`.
2. *Branch to deploy*: `desarrollo`. Netlify leerá `netlify.toml` (pruebas + compilación).
3. Antes de publicar, en **Site configuration → Environment variables** agrega:

   | Variable | Valor |
   |---|---|
   | `VITE_PORTAL360_MODO` | `autenticado` |
   | `VITE_SUPABASE_URL` | `https://TU_REFERENCIA.supabase.co` |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | la clave **publicable** (`sb_publishable_…`), de *Project Settings → API Keys* |

4. **Site configuration → Change site name**: por ejemplo `portal360-auth` (debe coincidir con las URL de los pasos 2 y 4).
5. Publica. El sitio de demostración actual **no** lleva esas variables, así que sigue igual.

> Si alguna variable falta o está mal, el sitio autenticado muestra «Portal360 no está configurado»
> en lugar de pasar en silencio a la demostración.

## Paso 6. Primera prueba real (con datos ficticios)

1. Abre el sitio autenticado y entra con `valeria.rojas@portal360.example` y la contraseña que tú le
   pusiste en la fase 3. Debe abrir la **Consola de RR. HH.**
2. Ve a **Cuentas y accesos**. Las 4 cuentas de prueba deben aparecer como «Cuenta activa».
3. **Nueva ficha** con tu correo de prueba (paso 3) → **Enviar invitación** → abre el correo → enlace →
   define la contraseña → entras a «Mi Portal».
4. Como Valeria, **desactiva** esa ficha de prueba con un motivo. En la otra ventana, la persona es
   expulsada en menos de 5 minutos (o al volver a la pestaña) y no puede volver a entrar.
5. **Reactívala** y comprueba que puede entrar de nuevo.
6. Prueba «¿Olvidaste tu contraseña?» con tu correo de prueba.

En la fase 4 solo **cuentas y fichas** usan datos reales. Los demás módulos (solicitudes, inducción,
desempeño, bonos…) aparecen vacíos y avisan de que se conectarán en la fase 5.

## Si algo falla

| Mensaje | Causa probable | Qué hacer |
|---|---|---|
| «Portal360 no está configurado» | Falta o está mal una variable de Netlify | Revisa el paso 5 y vuelve a publicar. |
| «No se pudo contactar el servicio de cuentas…» | Función no publicada o CORS | Paso 4; revisa que `PORTAL360_ORIGENES` sea exactamente la dirección del sitio (sin `/` final). |
| «Supabase no pudo enviar el correo…» | SMTP sin configurar o límite alcanzado | Paso 3. |
| «El enlace venció o ya se usó» | Pasaron más de 24 h o se abrió dos veces | RR. HH. pulsa «Reenviar». |
| «Tu cuenta no está vinculada a ninguna ficha» | La cuenta existe en Auth pero no hay ficha con ese correo, o la persona abrió un enlace de una invitación vencida, reemplazada o revocada | Crea la ficha con el mismo correo (si falta) y pulsa «Invitar» o «Reenviar»: como ya tiene cuenta, recibirá un enlace para crear su contraseña y quedará vinculada al entrar. |
| «Atención: … no se pudo bloquear la cuenta en Supabase Auth» | Auth no respondió al desactivar o reactivar | La base ya aplicó el cambio (una cuenta desactivada no ve nada). Pulsa **Reintentar en Supabase Auth** en esa misma ventana. |
| «Debe quedar al menos una persona de RR. HH. con acceso activo» | Se intentó quitar el acceso, la ficha o el rol a la última persona de RR. HH. que puede entrar | Es una protección: primero da el rol de RR. HH. a otra persona con cuenta activa. |

### Si Supabase Auth falla al desactivar o reactivar

El orden es siempre **primero la base, después Auth**, así que un fallo de Auth nunca deja datos a la vista:

| Falla al… | Estado | Qué ve la persona | Cómo se corrige |
|---|---|---|---|
| Desactivar | Base: desactivada. Auth: sin bloquear | Puede iniciar sesión, pero Portal360 la expulsa al instante y la base no le muestra nada | Botón **Reintentar en Supabase Auth** |
| Reactivar | Base: activa. Auth: bloqueada | No puede iniciar sesión (lo seguro) | Botón **Reintentar en Supabase Auth** |

Para revisar en cualquier momento que Auth y la base coinciden, ejecuta `supabase/11_verificacion_fase4.sql`:
la fila 18 («Cuentas cuyo bloqueo en Auth no coincide con la base») debe dar 0. Si no da 0 y ya cerraste
la ventana del aviso, en **Cuentas y accesos** pulsa el icono de flechas (**Reintentar en Supabase Auth**)
en la fila de esa persona. Se puede repetir sin riesgo: aplica en Auth lo que dice la base.
