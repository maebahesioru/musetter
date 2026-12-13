import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sikotter.app',
  appName: 'Sikotter',
  webDir: 'out',
  server: {
    url: 'https://sikotter.f5.si',
    cleartext: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      backgroundColor: '#1d9bf0',
      showSpinner: false,
    },
    StatusBar: {
      style: 'dark',
      backgroundColor: '#1d9bf0',
    },
    Keyboard: {
      resize: 'body',
      resizeOnFullScreen: true,
    },
  },
  android: {
    allowMixedContent: true, // 開発用
  },
  ios: {
    contentInset: 'automatic',
    scheme: 'Sikotter',
  },
};

export default config;
