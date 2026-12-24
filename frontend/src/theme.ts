import { createSystem, defaultConfig, defineConfig } from "@chakra-ui/react";

const config = defineConfig({
  globalCss: {
    "html, body, #root": {
      minHeight: "100%",
    },
    body: {
      margin: "0",
      bg: "background",
      color: "text",
      fontFamily: "body",
    },
  },
  theme: {
    tokens: {
      fonts: {
        body: { value: "'Segoe UI', system-ui, sans-serif" },
        heading: { value: "'Segoe UI Variable Display', 'Segoe UI', system-ui, sans-serif" },
      },
    },
    textStyles: {
      hero: { value: { fontFamily: "heading", fontWeight: "300", fontSize: { base: "2.5rem", md: "4rem" }, lineHeight: "1.08" } },
      display: { value: { fontFamily: "heading", fontWeight: "300", fontSize: { base: "1.875rem", md: "2.5rem" }, lineHeight: "1.15" } },
    },
    semanticTokens: {
      // _light is the day palette, also used inside every Sheet; _dark is the night palette.
      colors: {
        background: { value: { _light: "#e4ecee", _dark: "#17232b" } },
        surface: { value: { _light: "#f8faf9", _dark: "#1f303a" } },
        text: { value: { _light: "#1a272e", _dark: "#e6edef" } },
        muted: { value: { _light: "#445962", _dark: "#b7c8ce" } },
        primary: { value: { _light: "#9a4116", _dark: "#f0b08b" } },
        border: { value: { _light: "#cdd8db", _dark: "#3d5763" } },
        success: { value: { _light: "#1f6b3f", _dark: "#8fd6a8" } },
        warning: { value: { _light: "#8a4b00", _dark: "#f3c27a" } },
        error: { value: { _light: "#a92a20", _dark: "#ffab9f" } },
        ridge: {
          far: { value: { _light: "#d3dfe2", _dark: "#1d2d36" } },
          middle: { value: { _light: "#c1d2d6", _dark: "#233842" } },
          near: { value: { _light: "#aec4ca", _dark: "#2a4450" } },
          front: { value: { _light: "#9bb6be", _dark: "#33525e" } },
        },
        clay: {
          solid: { value: "#e9a178" },
          contrast: { value: "#17232b" },
          fg: { value: { _light: "#9a4116", _dark: "#f0b08b" } },
          subtle: { value: { _light: "#fae5da", _dark: "#4a3a33" } },
          muted: { value: { _light: "#f4cfbb", _dark: "#5f473c" } },
          emphasized: { value: { _light: "#ecb596", _dark: "#7a5847" } },
          focusRing: { value: "#e9a178" },
          border: { value: { _light: "#ecb596", _dark: "#7a5847" } },
        },
      },
    },
  },
});

export const system = createSystem(defaultConfig, config);
