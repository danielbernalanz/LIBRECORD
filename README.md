# Librecord

Plataforma de comunicación y colaboración con aplicación web y de escritorio: transferencia de archivos, almacenamiento, salas para ver contenido en grupo, navegador integrado, voz y actualizaciones automáticas.

> **Estado:** versión 0.2 en fase de diseño. Este documento recoge la arquitectura decidida. Los módulos todavía **no están implementados**: los adaptadores reales de Google Drive, WebRTC, R2 y los reproductores necesitan desarrollo y pruebas.

## Stack

| Capa | Tecnología |
|------|------------|
| Backend | Rust + Axum |
| Escritorio | Tauri 2 |
| Web | SvelteKit |
| Base de datos | PostgreSQL |
| Caché / estado efímero | Redis |
| Tiempo real | WebSockets |
| Voz | LiveKit |
| Cloud | Fly.io |
| Arquitectura | Monolito modular |

## Decisiones de la versión 0.2

| Área | Decisión |
|------|----------|
| Transfer | P2P (WebRTC) primero, con relay en la nube (R2) de respaldo |
| Storage | Google Drive como almacenamiento central de archivos públicos |
| Privacidad | Cloudflare R2 para archivos privados y temporales |
| Watch | Salas sincronizadas con navegador integrado multiproveedor |
| Browser | WebView nativo de Tauri (sin motor Chromium propio) |
| Updater | Tauri Updater 2: descarga automática e instalación controlada, con firma |

### Por qué un monolito modular

Librecord es un **monolito modular con adaptadores de proveedores**, no un conjunto de microservicios prematuros. Transfer, Storage, Watch, Browser y Updater tienen contratos independientes, pero comparten autenticación, permisos, eventos, base de datos y despliegue. El backend se organiza en crates Rust independientes dentro del mismo monorepo.

## Arquitectura

```
Clientes: SvelteKit Web · Tauri Desktop · SDK compartido
        │  REST + WebSockets
        ▼
Librecord Core (Axum): Identity · Permissions · REST API · WebSockets
        │
        ├── Transfer   P2P · TURN · Relay
        ├── Storage    Drive · R2 · S3
        ├── Watch      Rooms · Sync · Queue
        ├── Browser    WebView · Providers
        ├── Updater    Releases · Signatures
        └── Voice      LiveKit
        │
        ▼
Adaptadores de infraestructura: PostgreSQL · Redis · Google Drive · R2 · TURN · LiveKit
```

## Módulos

### Core
Identidad, permisos, API REST y servidor WebSocket compartidos por todos los módulos.

### Transfer
Envío de archivos entre usuarios. Intenta primero una conexión WebRTC P2P (con TURN si hace falta atravesar NAT) y, si falla, usa un relay en la nube a través de R2.

### Storage
Capa de almacenamiento con adaptadores intercambiables:
- **Google Drive:** almacenamiento central para archivos públicos/compartidos.
- **R2:** archivos privados y temporales.
- **S3:** adaptador compatible.

### Watch
Salas para ver contenido en grupo: sincronización de reproducción, cola de contenido y proveedores multimedia.

### Browser
Navegador integrado en la app de escritorio usando el WebView nativo de cada plataforma vía Tauri. Incluye pestañas, navegación, favoritos, historial y modo Watch.

- En sitios compatibles se usan los reproductores oficiales integrados.
- En el resto se usa una vista web independiente o pantalla compartida, respetando las restricciones de cada proveedor.
- La app web ofrece una experiencia equivalente cuando el navegador lo permite, pero no todas las capacidades del escritorio.

### Updater
Tauri Updater 2: comprobación y descarga automática de versiones, verificación de firma e instalación controlada por el usuario.

### Voice
Voz en tiempo real sobre LiveKit.

## Hoja de ruta

Pendiente para la entrega 0.2:

- [ ] Interfaces (traits) Rust de cada módulo y sus adaptadores
- [ ] Migraciones SQL `0002`
- [ ] Contratos de la API REST
- [ ] Contratos de eventos WebSocket
- [ ] Configuración de proveedores (Google Drive, R2, TURN, LiveKit)
- [ ] Capacidades (permissions) de Tauri
- [ ] Workflows de compilación y publicación (incluida la firma de releases)
- [ ] Implementación y pruebas de los adaptadores reales: Drive, WebRTC, R2 y reproductores
