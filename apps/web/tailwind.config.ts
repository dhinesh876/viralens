import type { Config } from 'tailwindcss';

export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#F3F5F8',
        ink: '#0E1628',
        mute: '#5A6479',
        line: '#DCE1EA',
        cobalt: { DEFAULT: '#2447F5', dark: '#1A35C4', soft: '#E8EDFF' },
        hi: '#FFE45C',
        ok: '#0F7B5F',
        warn: '#B45309',
        bad: '#C2331F',
      },
      fontFamily: {
        sans: ['"Instrument Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        serif: ['Newsreader', 'Georgia', 'Cambria', 'serif'],
      },
      boxShadow: { lift: '0 1px 2px rgba(14,22,40,.06), 0 8px 24px -12px rgba(14,22,40,.18)' },
    },
  },
  plugins: [],
} satisfies Config;
