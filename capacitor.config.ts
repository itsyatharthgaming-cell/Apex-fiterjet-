import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.machfour.racing',
  appName: 'MACH FOUR',
  webDir: 'dist',
  backgroundColor: '#0d1624',
  android: {
    allowMixedContent: false,
    backgroundColor: '#0d1624',
  },
};

export default config;
