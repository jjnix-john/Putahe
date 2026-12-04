/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./components/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        forest: "#55903B",
        garden: "#7EAF67",
        sage: "#A5C695",
        mist: "#C8DCBE",
        mint: "#E4F4E1",
        malachite: "#55903B",
        "brand-dark": "#55903B",
        olive: {
          light: "#4F6347",
          DEFAULT: "#5E7355",
          dark: "#2D3B26",
        },
        khaki: "#2D3B26",
      },
    },
  },
  plugins: [],
};
