import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.plcstudio.s71200sim',
  appName: 'S7-1200 3D Sim',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
    backgroundColor: '#0b0f17'
  },
  server: {
    androidScheme: 'https'
  }
};

export default config;
