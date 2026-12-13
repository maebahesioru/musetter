import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.musetter.app',
  appName: 'Musetter',
  webDir: 'out',
  server: {
    url: 'https://musetter.hikamers.app',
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
    scheme: 'Musetter',
  },
};

export default config;
