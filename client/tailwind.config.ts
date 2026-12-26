// client/tailwind.config.ts
import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#0B0F19',
        card: '#131A2A',
        cardHover: '#192236',
      },
    },
  },
  plugins: [],
};

export default config;