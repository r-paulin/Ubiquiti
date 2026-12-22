import { defineConfig } from 'astro/config';
import react from '@astrojs/react';

// GitHub Pages project site: https://r-paulin.github.io/Ubiquiti/
export default defineConfig({
  site: 'https://r-paulin.github.io',
  base: '/Ubiquiti/',
  integrations: [react()],
});
