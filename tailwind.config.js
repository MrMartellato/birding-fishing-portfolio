/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'Georgia', 'Cambria', 'serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        ink: {
          950: '#070912',
          900: '#0b0e1c',
          800: '#111528',
          700: '#1a2038',
        },
        cream: '#f5efe4',
        primary: {
          50: '#f3e8ff',
          100: '#e9d5ff',
          200: '#d8b4fe',
          300: '#c084fc',
          400: '#a855f7',
          500: '#9333ea',
          600: '#7e22ce',
          700: '#6b21a8',
          800: '#581c87',
          900: '#3b0764',
        },
        dark: {
          bg: '#0f0f1e',
          surface: '#1a1a2e',
          card: '#16213e',
        },
        pastel: {
          blue: '#b8d4f0',
          pink: '#f5c2e7',
          purple: '#c5a3ff',
          green: '#b8e6b8',
          yellow: '#fef3a9',
          orange: '#ffd4a3',
        },
      },
    },
  },
  plugins: [],
}
