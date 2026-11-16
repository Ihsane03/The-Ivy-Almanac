import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.wearbrain.app',
  appName: 'wearBrain',
  webDir: 'dist/wear-browser',
  server: {
    // Développement uniquement : recharge live depuis `npm start` sur Windows.
    // À supprimer (ou commenter) pour les builds de production destinés à l'appareil.
    url: 'http://localhost:8100',
    cleartext: true,
  },
  ios: {
    contentInset: 'always',
    scrollEnabled: true,
    backgroundColor: '#FFFFFF',
    allowsBackwardsNavigationGestures: true,
  },
};

export default config;
