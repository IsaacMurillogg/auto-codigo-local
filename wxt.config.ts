import { defineConfig } from 'wxt';

export default defineConfig({
  manifest: {
    name: 'Kodo',
    description: 'Detecta tus códigos de verificación en Gmail y los pega con un clic.',
    permissions: ['storage', 'alarms', 'activeTab', 'identity'],
    host_permissions: ['https://gmail.googleapis.com/*'],
  },
});
