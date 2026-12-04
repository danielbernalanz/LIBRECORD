# LIBRECORD

Plataforma de comunicación y colaboración basada en una aplicación web Next.js,
PostgreSQL y WebRTC.

> Estado actual: los módulos web principales están implementados. Para habilitar
> el almacenamiento Drive y publicar en producción todavía hay que configurar
> servicios externos, aplicar migraciones y completar la autorización del
> propietario.

## Estado implementado

- Proyecto Next.js 16 con TypeScript.
- Registro, inicio de sesión y perfil mediante Better Auth.
- PostgreSQL mediante Neon y Drizzle.
- Llamadas de voz P2P con WebRTC.
- Transferencias P2P de archivos y salas Watch sincronizadas.
- Almacenamiento en Google Drive del propietario, con OAuth de servidor y
  tokens cifrados en PostgreSQL; Cloudflare R2 está disponible como alternativa.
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
| Almacenamiento | Google Drive del propietario o Cloudflare R2 |
| Despliegue web | Vercel |

## Plataformas necesarias

1. **GitHub**: código fuente y control de versiones.
2. **Neon**: PostgreSQL y datos de la aplicación.
3. **Google Cloud**: Drive API y OAuth si se elige Google Drive.
4. **Vercel**: publicación HTTPS de la aplicación web.

No se necesita una API externa para probar las llamadas. Los servidores TURN
pueden ser necesarios más adelante para atravesar NAT o firewalls.

## Configurar Neon

Crea el proyecto en https://console.neon.tech y copia la cadena de conexión.

```bash
cp .env.example .env.local # solo la primera vez
```

Si `.env.local` ya existe, no lo sobrescribas: conserva tus credenciales y
añade o edita las variables que falten.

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
4. Configura `DATABASE_URL`, `BETTER_AUTH_SECRET` (genera uno con
   `openssl rand -base64 32`) y `BETTER_AUTH_URL` en las variables de entorno.
5. Configura solo el proveedor de almacenamiento elegido.
6. Pulsa **Deploy**.

La configuración de `Root Directory` debe ser `./`, no una subcarpeta vacía.

## Nota sobre RNNoise

El sistema Python adjunto utiliza RNNoise directamente. RNNoise no está cargado
actualmente dentro del navegador. Esta versión usa las funciones de audio
integradas en WebRTC. Para usar exactamente RNNoise en la web habrá que añadir
una implementación WebAssembly y validarla en distintos navegadores.

## Preparar producción

1. Configura `DATABASE_URL`, `BETTER_AUTH_SECRET` y `BETTER_AUTH_URL` en Vercel.
2. Elige un proveedor: para Cloudflare R2, configura `STORAGE_PROVIDER=r2`,
   `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` y
   `R2_BUCKET_NAME`.
3. Alternativamente, para usar el Drive del propietario, establece
   `STORAGE_PROVIDER=google-drive`,
   `GOOGLE_DRIVE_OWNER_EMAIL`, `GOOGLE_DRIVE_CLIENT_ID` y
   `GOOGLE_DRIVE_CLIENT_SECRET`. El propietario debe iniciar sesión en LIBRECORD
   con ese mismo correo y pulsar **Conectar Google Drive** en su perfil. El
   refresh token se cifra con `BETTER_AUTH_SECRET` y se guarda en PostgreSQL;
   no se copia a una variable ni se envía al navegador.
4. En Google Auth Platform, añade el alcance
   `https://www.googleapis.com/auth/drive.file` y registra el callback
   `http://localhost:3000/api/storage/google/callback` como URI de redirección
   local. Para producción, registra también
   `https://TU-DOMINIO/api/storage/google/callback` y usa el mismo dominio en
   `BETTER_AUTH_URL` (o define `GOOGLE_DRIVE_REDIRECT_URI` explícitamente).
5. Opcionalmente configura TURN con `NEXT_PUBLIC_TURN_URLS`,
   `NEXT_PUBLIC_TURN_USERNAME` y `NEXT_PUBLIC_TURN_CREDENTIAL`.
6. Ejecuta `npm ci`, `npm run db:migrate`, `npm run lint` y `npm run build`
   antes de publicar.
7. Usa HTTPS y un dominio estable para `BETTER_AUTH_URL`.

Para desarrollo local, copia `.env.example` a `.env.local` y coloca ahí los
valores reales. `.env.local` está excluido de Git; no compartas ni confirmes
Client Secrets. El propietario debe estar agregado como usuario de prueba en
Google Auth Platform mientras la pantalla de consentimiento esté en modo Testing.
En Testing, Google puede caducar los refresh tokens a los siete días; antes de
un uso continuo en producción, publica la pantalla de consentimiento y completa
los requisitos de verificación que Google indique.
