/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef4ff',
          100: '#dbe7ff',
          200: '#bcd2ff',
          300: '#8fb3ff',
          400: '#5b8bf5',
          500: '#2563eb',
          600: '#1d4fc4',
          700: '#1e3a8a',
          800: '#1a3170',
          900: '#0f1f4d',
        },
      },
      fontFamily: {
        sans: ['"Hind Siliguri"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
