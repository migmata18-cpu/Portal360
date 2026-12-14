# Portal360

Aplicación web para digitalizar y centralizar la gestión de Recursos Humanos.

Proyecto final de IA Aplicada en Relaciones Industriales, UCAB.

## Módulos

- Permisos y vacaciones
- Inducción (Onboarding)
- Histórico de incidencias

## Tecnologías

React, Vite, TypeScript, Supabase y Netlify. Desarrollado con Claude Code.

## Estado

En desarrollo. Todos los datos utilizados son ficticios.

- **Demostración pública:** datos ficticios locales, sin conexión a Supabase.
- **Modo autenticado (fase 4):** inicio de sesión real, invitaciones y gestión de accesos.
  Configuración: `docs/fase4-configuracion.md`.
- **Fase 5:** todos los módulos del modo autenticado guardan sus datos en Supabase (con RLS, archivos privados
  y cálculos definitivos en el servidor). Pasos: `docs/fase5-configuracion.md`.
