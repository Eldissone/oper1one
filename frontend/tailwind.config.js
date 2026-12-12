module.exports = {
  content: [
    "./src/pages/**/*.{html,js}",
    "./src/js/**/*.js",
    "./src/components/**/*.{html,js}",
    "./*.{html,js}"
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        "primary": "#FF7A00",
        "background-light": "#f6f7f8",
        "background-dark": "#1A1A1A",
        "text-main": "#333333",
        "success": "#2ECC71",
        "warning": "#F39C12",
        "danger": "#E74C3C",
        "pro": "#8B5CF6",
        "premium": "#FFD700",
      },
      fontFamily: {
        "display": ["Manrope", "sans-serif"]
      },
    },
  },
  plugins: [],
}
