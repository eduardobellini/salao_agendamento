/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  // No celular o :hover fica "grudado" no item tocado, inclusive ao rolar a lista
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      fontFamily: {
        // Mesma dupla do site do Studio: serifa clássica nos títulos, fonte do sistema no texto
        sans: ['system-ui', '"Segoe UI"', 'Roboto', 'sans-serif'],
        display: ['Georgia', '"Times New Roman"', 'serif'],
      },
      colors: {
        // Vinho do Mediterrâneo Studio de Beleza — a única cor de destaque do app
        brand: {
          50: '#fbf3f1',
          100: '#f5e9e5',
          200: '#f1d7d4',
          300: '#e0aca8',
          400: '#a12b37',
          500: '#841e2b',
          600: '#721826',
          700: '#66131e',
          800: '#472024',
          900: '#201111',
        },
        // Neutros puxados para o rosado (papel, blush, tinta), como no site
        gray: {
          50: '#fffaf7',
          100: '#f7eeea',
          200: '#e6d6d2',
          300: '#cfb5b0',
          400: '#7d696b',
          500: '#645355',
          600: '#524244',
          700: '#3f2f31',
          800: '#30181b',
          900: '#281719',
        },
        // Rosa claro usado sobre fundos escuros (botões e destaques do cabeçalho)
        petal: {
          100: '#ffe3da',
          200: '#ffc7be',
          300: '#f3b3aa',
          400: '#e8b6b0',
        },
      },
      // Cantos discretos, como nos botões e cartões do site (4–8px)
      borderRadius: {
        md: '3px',
        lg: '4px',
        xl: '5px',
        '2xl': '6px',
        '3xl': '8px',
      },
      boxShadow: {
        'soft': '0 1px 2px rgba(64, 20, 26, 0.04), 0 12px 36px -14px rgba(64, 20, 26, 0.12)',
        'float': '0 2px 4px rgba(64, 20, 26, 0.08), 0 24px 48px -16px rgba(64, 20, 26, 0.28)',
        'brand': '0 8px 18px -10px rgba(132, 30, 43, 0.6)',
      },
      zIndex: {
        nav: '40',
        modal: '50',
      },
      keyframes: {
        fadein: { from: { opacity: '0' }, to: { opacity: '1' } },
        slideup: { from: { transform: 'translateY(100%)' }, to: { transform: 'translateY(0)' } },
        etapa: {
          from: { transform: 'translateX(12px)', opacity: '0' },
          to: { transform: 'none', opacity: '1' },
        },
        surgir: {
          from: { transform: 'translateY(10px)', opacity: '0' },
          to: { transform: 'none', opacity: '1' },
        },
        pop: {
          '0%': { transform: 'scale(0.96)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
      },
      animation: {
        fadein: 'fadein .2s ease-out',
        etapa: 'etapa .2s cubic-bezier(.2,.8,.2,1)',
        surgir: 'surgir .25s cubic-bezier(.2,.8,.2,1) backwards',
        // Rápido o bastante para parecer vivo: com 6s por volta parecia travado
        carregando: 'spin .9s linear infinite',
        slideup: 'slideup .28s cubic-bezier(.2,.8,.2,1)',
        pop: 'pop .22s cubic-bezier(.2,.8,.2,1)',
      },
    },
  },
  plugins: [],
}
