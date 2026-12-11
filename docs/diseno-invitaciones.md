# Diseño: cuentas por invitación de Recursos Humanos (para la fase 4)

> Diseño previo (fase 3). Lo implementado en la fase 4 está en `supabase/10_fase4_acceso.sql`,
> `docs/fase4-configuracion.md` y `docs/revision-seguridad-fase4.md` (una sola Edge Function, `gestionar-acceso`).

Estado: **implementado en la fase 4** (pendiente de ejecutar en Supabase y publicar; ver `docs/fase4-configuracion.md`).
Las dos Edge Functions previstas (`invitar-empleado` y `desactivar-cuenta`) se unieron en una sola: `gestionar-acceso`.

## Principios

1. **Nadie se registra solo.** El registro público de Supabase se desactiva. Solo existen las cuentas
   que RR. HH. invita.
2. **El rol lo decide la ficha, no la cuenta.** Una cuenta solo da identidad; los permisos salen de
   `empleados.rol`, que únicamente RR. HH. cambia (`cambiar_rol`), nunca sobre su propia cuenta.
3. **La invitación la valida el servidor.** El navegador nunca usa la clave `service_role`.
4. **Vínculo seguro.** La cuenta se une a la ficha solo con el correo confirmado y la ficha activa
   (ya implementado en `03_funciones.sql`).

## Flujo

```mermaid
sequenceDiagram
  actor RH as RR. HH.
  participant App as Portal360 (navegador)
  participant EF as Edge Function invitar-empleado
  participant DB as Base de datos
  participant Auth as Supabase Auth
  actor P as Persona invitada
  RH->>App: Crea la ficha (nombre, correo, cargo, rol, supervisor)
  App->>DB: insert en empleados (política: solo RR. HH.)
  RH->>App: «Enviar invitación»
  App->>EF: POST con el JWT de RR. HH. y el id de la ficha
  EF->>DB: ¿El JWT es de RR. HH. activa? ¿La ficha está activa y sin cuenta?
  EF->>Auth: auth.admin.inviteUserByEmail(correo, redirectTo=/activar)
  EF->>DB: Registra la invitación (quién, cuándo, vence)
  Auth-->>P: Correo con enlace de un solo uso
  P->>App: Abre /activar y define su contraseña
  App->>Auth: updateUser({ password })
  Auth->>DB: email_confirmed_at → trigger vincula la ficha
  P->>App: Entra con su rol según la ficha
```

## Piezas necesarias en la fase 4

| Pieza | Detalle |
|---|---|
| Ajuste en Supabase | *Authentication → Sign In / Providers*: desactivar «Allow new users to sign up». Mantener «Confirm email». |
| URL de redirección | Añadir solo los dominios de Portal360 (Netlify) a *URL Configuration → Redirect URLs*. |
| Tabla `invitaciones` | `empleado_id`, `enviada_por`, `enviada_en`, `vence_en`, `estado` (Enviada, Aceptada, Revocada, Vencida); solo inserción; visible para RR. HH. |
| Edge Function `invitar-empleado` | Verifica el JWT con la base (no con el frontend), comprueba que no exista cuenta, invita y registra. Límite de reenvíos. |
| Edge Function `desactivar-cuenta` | Al desactivar una ficha, bloquea el acceso en Auth (además del bloqueo que ya aplica la base). |
| Página `/activar` | Definir contraseña con requisitos mínimos; mensajes claros si el enlace venció. |
| Recuperar contraseña | Flujo estándar de Supabase (`resetPasswordForEmail`), con la misma lista de redirecciones. |
| Correo (SMTP) | El correo incluido en Supabase solo envía a miembros del proyecto: hace falta un SMTP propio para invitar a personas reales. |
| Modo demostración | Se conserva con una variable de entorno; las cuentas ficticias `@portal360.example` se crean desde el panel con «Auto Confirm User», porque esos correos no reciben mensajes. |

## Casos y respuestas

| Caso | Respuesta |
|---|---|
| Alguien intenta registrarse por su cuenta | Supabase responde «Signups not allowed». |
| Alguien recibe un enlace reenviado | El enlace es de un solo uso y vence; además solo vincula el correo invitado. |
| RR. HH. invita a un correo ya vinculado | La Edge Function lo rechaza. |
| Una persona cambia de rol | RR. HH. usa `cambiar_rol`; la sesión toma el nuevo rol en la siguiente consulta, sin nueva invitación. |
| Una persona deja la empresa | Ficha inactiva (la base ya no le muestra nada) y cuenta bloqueada en Auth. El historial se conserva. |
| Se pierde la única cuenta de RR. HH. | Recuperación por el administrador del proyecto desde el panel de Supabase (procedimiento documentado, sin claves en el código). |
