import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'pt.viamedia.app',
  appName: 'Via Media',
  // Saída estática do React Router (ssr: false). O app abre direto no login (ver src/routes/home.tsx).
  webDir: 'build/client',
  plugins: {
    // Fotos só pela câmara nativa: o código nunca pede CameraSource.Photos (galeria).
    Camera: { presentationStyle: 'fullscreen' },
  },
}

export default config
