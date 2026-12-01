import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.octosystem.app',
  appName: 'Octo',
  webDir: '../web/dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
