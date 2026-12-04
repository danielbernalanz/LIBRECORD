# Plan de implementación de LIBRECORD

## Objetivo

Construir una plataforma web de comunicación y colaboración con llamadas,
transferencia de archivos, almacenamiento, salas Watch, navegador integrado
y una capa de escritorio futura.

## Principios

1. Implementar verticalmente: datos, API, interfaz y pruebas por cada módulo.
2. Mantener contratos independientes para proveedores y adaptadores.
3. Usar HTTPS, autenticación, autorización y variables secretas.
4. No exponer llaves privadas ni cadenas de base de datos.
5. Hacer primero un núcleo fiable y luego integrar proveedores externos.

## Fases

### Fase 1 — Fundación

- Configurar Neon y migraciones Drizzle.
- Añadir identidad, sesiones y verificación.
- Centralizar configuración y errores.
- Añadir salud de aplicación y base de datos.

### Fase 2 — Identidad

- Registro e inicio de sesión con contraseña.
- Sesiones persistentes.
- Rutas protegidas.
- Perfil de usuario.

### Fase 3 — Almacenamiento

- Contrato `StorageAdapter`.
- Archivos públicos y privados.
- Metadatos y permisos.
- Adaptador inicial con Neon o almacenamiento compatible.

### Fase 4 — Transferencia

- Transferencia P2P de archivos con WebRTC.
- Lotes, progreso y reintentos.
- Metadatos persistentes.
- Relay o almacenamiento temporal como respaldo.

### Fase 5 — Voz

- Salas de voz por usuario autenticado.
- Micrófono, silencio y colgar.
- ICE, STUN y TURN.
- Limpieza de salas vencidas.

### Fase 6 — Watch

- Crear y unirse a salas.
- Estado sincronizado de reproducción.
- Participantes y permisos.
- Cola multimedia.

### Fase 7 — Navegador integrado

- Navegación segura.
- Integración de reproductores compatibles.
- Fallback controlado.
- Persistencia de favoritos e historial.

### Fase 8 — Escritorio

- Crear aplicación Tauri.
- Compartir autenticación, API y contratos web.
- Actualizador firmado.
- Empaquetado y publicación.

### Fase 9 — Tiempo real

- Presencia.
- Eventos de sala.
- Notificaciones.
- Reconexión y sincronización.

### Fase 10 — Calidad y publicación

- Pruebas unitarias e integración.
- CI y revisión de dependencias.
- Seguridad, privacidad y límites de archivos.
- Producción en Vercel y Neon.

## Orden de ejecución

La ejecución seguirá el mismo orden anterior. Las dependencias entre fases se
registran como trabajo operativo y cada fase se valida antes de continuar.

## Estado de ejecución

- Fundación: completada.
- Identidad: completada.
- Almacenamiento: adaptadores R2 y Google Drive; OAuth del propietario,
  cargas reanudables y tokens cifrados implementados. Requiere configurar el
  proveedor, aplicar la migración y autorizar la cuenta.
- Transferencias: WebRTC P2P implementado.
- Voz: WebRTC implementado.
- Watch: salas y sincronización implementadas.
- Navegador: navegación básica implementada.
- Escritorio: shell Tauri preparado.
- Tiempo real: implementación inicial por polling compatible con Vercel.
- Calidad: CI, lint y build activos; falta validar los servicios externos con
  credenciales y entorno de producción.
