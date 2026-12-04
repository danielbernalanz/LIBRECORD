# LIBRECORD

Plataforma de comunicación y colaboración basada en una aplicación web Next.js,
PostgreSQL y WebRTC.

> Estado actual: base web de llamadas de voz en desarrollo. La arquitectura
> completa y los módulos restantes siguen pendientes de implementación.

## Estado implementado

- Proyecto Next.js 16 con TypeScript.
- Conexión preparada para PostgreSQL mediante Neon y Drizzle.
- Llamadas de voz P2P con WebRTC.
- Señalización HTTP temporal mediante tablas PostgreSQL.
- Supresión de ruido, cancelación de eco y control automático de ganancia
  proporcionados por el navegador.
- Rutas de estado y comprobación de salud.

## Arquitectura prevista

| Área | Tecnología prevista |
|------|---------------------|
| Web | Next.js / React |
| Escritorio | Tauri 2 |
| Base de datos | PostgreSQL en Neon |
| Voz | WebRTC; LiveKit como opción futura |
| Transferencia | WebRTC P2P con relay futuro |
| Almacenamiento | Google Drive y almacenamiento privado futuro |
| Despliegue web | Vercel |

## Plataformas necesarias

1. **GitHub**: código fuente y control de versiones.
2. **Neon**: PostgreSQL y datos de la aplicación.
3. **Vercel**: publicación HTTPS de la aplicación web.

No se necesita una API externa para probar las llamadas. Los servidores TURN
pueden ser necesarios más adelante para atravesar NAT o firewalls.

## Configurar Neon

Crea el proyecto en https://console.neon.tech y copia la cadena de conexión.

```bash
cp .env.example .env.local
```

Configura `.env.local`:

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require"
```

No subas `.env.local` a GitHub ni pegues la cadena en capturas o mensajes.

## Ejecutar

```bash
npm install
npm run db:generate
npm run db:migrate
npm run dev
```

Abre http://localhost:3000. El acceso al micrófono requiere HTTPS o localhost.

## Comandos de base de datos

```bash
npm run db:generate
npm run db:migrate
npm run db:studio
```

## Desplegar en Vercel

1. Importa este repositorio en https://vercel.com/new.
2. Selecciona el framework **Next.js**.
3. Deja el directorio raíz como `./`.
4. Configura `DATABASE_URL` en las variables de entorno.
5. Aplica la variable a Production, Preview y Development.
6. Pulsa **Deploy**.

La configuración de `Root Directory` debe ser `./`, no una subcarpeta vacía.

## Nota sobre RNNoise

El sistema Python adjunto utiliza RNNoise directamente. RNNoise no está cargado
actualmente dentro del navegador. Esta versión usa las funciones de audio
integradas en WebRTC. Para usar exactamente RNNoise en la web habrá que añadir
una implementación WebAssembly y validarla en distintos navegadores.
