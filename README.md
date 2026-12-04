# LIBRECORD

Base web de llamadas de voz creada con Next.js, WebRTC y PostgreSQL mediante Neon.

## Plataformas necesarias

1. **GitHub**: alojamiento y control de versiones del código.
2. **Neon**: crea un proyecto PostgreSQL y copia la cadena de conexión.
3. **Vercel**: despliegue de la aplicación web.

No necesitas API de pago para probar la llamada dentro de la misma red. Fuera
de ella puede requerirse un servicio TURN para superar firewalls o NAT.

## Configuración de Neon

```bash
cp .env.example .env.local
npm install
npm run dev
```

Reemplaza `DATABASE_URL` en `.env.local` con la cadena de conexión de Neon:

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require"
```

Abre http://localhost:3000. Los navegadores exigen HTTPS o localhost para
permitir el acceso al micrófono.

## Funcionamiento de la llamada

- El usuario crea una sala y comparte el código mostrado.
- El otro usuario introduce el código y pulsa **Unirme**.
- Las ofertas, respuestas y candidatos ICE se intercambian mediante Neon.
- El navegador usa cancelación de eco, supresión de ruido y control automático
  de ganancia.
- El audio viaja directamente entre los navegadores mediante WebRTC.

El sistema adjunto usa RNNoise nativo desde Python. RNNoise no se carga
directamente en esta app web; para usar exactamente ese modelo habría que
integrar una versión WebAssembly y mantener pruebas de compatibilidad.
