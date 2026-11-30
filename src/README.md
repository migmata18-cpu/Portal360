# Organización del código

- `app/`: rutas de los portales.
- `portales/`: Mi Portal (trabajadores y supervisores), Consola de RR. HH. y protección por rol.
- `modulos/`: pantallas de cada módulo (solicitudes y fichas, asistente, calendario,
  documentos, configuración, equipo…). Reciben un `modo` personal o de gestión.
- `componentes/`: piezas reutilizables (etiquetas, tablas, ventanas, indicadores).
- `dominio/`: reglas de negocio y de acceso, con pruebas automáticas (`*.test.ts`):
  calendario laboral, cobertura, soportes, asistente, solicitudes y permisos por rol.
  Los feriados y permisos protegidos son referencias pendientes de validación legal (fase 2C).
- `datos/`: contrato del repositorio y su versión de demostración con datos ficticios.
  Supabase cumplirá el mismo contrato más adelante.
- `contexto/`: sesión de demostración (no es autenticación real).
- `tipos/`, `utilidades/`, `estilos/`: tipos de datos, ayudas y estilos.
- `pruebas.ts`: ayudas compartidas por las pruebas automáticas.
