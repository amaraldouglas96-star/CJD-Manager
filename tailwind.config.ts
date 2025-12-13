import type { Config } from 'tailwindcss';

export default {
  darkMode: ['class'],
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        background: '#1E1E1E',
        foreground: '#FFFFFF',
        border: '#3D3D3D',
      },
    },
  },
  plugins: [],
} satisfies Config;
