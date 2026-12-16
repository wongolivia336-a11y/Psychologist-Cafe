export type AppearancePreferences = {
  version: 1;
  direction: "gallery" | "mineral" | "nocturnal";
  theme: "light" | "dark" | "system";
  brightness: number;
  chroma: number;
  contrast: "normal" | "high";
  motion: "system" | "reduced" | "full";
};
// Serialize one self-contained scope so server bundling cannot rename a dependency
// independently of the inline script that runs before first paint.
function createAppearance() {
  const APPEARANCE_KEY = "cafe:appearance:v1";
  const DEFAULT_APPEARANCE: AppearancePreferences = {
    version: 1, direction: "gallery", theme: "light", brightness: 100,
    chroma: 50, contrast: "normal", motion: "system",
  };
  function normalizeAppearance(value: unknown): AppearancePreferences {
    const p = value && typeof value === "object" ? value as Partial<AppearancePreferences> : {};
    const number = (v: unknown, low: number, high: number, fallback: number) =>
      typeof v === "number" && Number.isFinite(v) ? Math.max(low, Math.min(high, Math.round(v))) : fallback;
    return {
      version: 1,
      direction: ["gallery", "mineral", "nocturnal"].includes(p.direction ?? "") ? p.direction! : "gallery",
      theme: ["light", "dark", "system"].includes(p.theme ?? "") ? p.theme! : "system",
      brightness: number(p.brightness, 72, 116, 100),
      chroma: number(p.chroma, 0, 100, 50),
      contrast: p.contrast === "high" ? "high" : "normal",
      motion: ["system", "reduced", "full"].includes(p.motion ?? "") ? p.motion! : "system",
    };
  }
  // Bounded OKLCH -> sRGB. Reduce chroma at the gamut boundary.
  function oklchHex(lightness: number, chroma: number, hue: number): string {
    const linear = (c: number) => {
      const a = c*Math.cos(hue*Math.PI/180), b = c*Math.sin(hue*Math.PI/180);
      const l = (lightness+0.3963377774*a+0.2158037573*b)**3;
      const m = (lightness-0.1055613458*a-0.0638541728*b)**3;
      const s = (lightness-0.0894841775*a-1.291485548*b)**3;
      return [4.0767416621*l-3.3077115913*m+0.2309699292*s,
        -1.2684380046*l+2.6097574011*m-0.3413193965*s,
        -0.0041960863*l-0.7034186147*m+1.707614701*s];
    };
    let c = chroma, rgb = linear(c);
    while (c > 0.0001 && rgb.some(v => v < 0 || v > 1)) { c *= 0.9; rgb = linear(c); }
    return "#" + rgb.map(v => {
      v = Math.max(0, Math.min(1, v));
      return Math.round(255*(v <= 0.0031308 ? 12.92*v : 1.055*v**(1/2.4)-0.055)).toString(16).padStart(2, "0");
    }).join("");
  }
  function appearanceTokens(p: AppearancePreferences, systemDark: boolean) {
    const dark = p.theme === "dark" || (p.theme === "system" && systemDark), high = p.contrast === "high";
    const hue = { gallery: dark ? 176 : 85, mineral: 155, nocturnal: 245 }[p.direction];
    const shift = (p.brightness - 100) / 100;
    const tone = (light: number, night: number, saturation = 0.025) =>
      oklchHex((dark ? night : light) + shift * 0.22, saturation * p.chroma / 100, hue);
    const ink = dark ? "#f1f2ea" : "#0a342e";
    return {
      "--ink": tone(0.954, 0.238, 0.088), "--raised": tone(0.916, 0.295, 0.073),
      "--paper": ink, "--muted": high ? ink : dark ? "#cfc5b6" : "#486359",
      "--accent": dark ? "#8fdbd8" : "#007660",
      "--line": high ? ink : dark ? "#f2dfbf40" : "#292f261f",
      "--shadow": dark ? "#00000055" : "#2827190e",
    };
  }
  function applyAppearance(p: AppearancePreferences) {
    const root = document.documentElement;
    const dark = p.theme === "dark" || (p.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    const reduced = p.motion === "reduced" || (p.motion === "system" && matchMedia("(prefers-reduced-motion: reduce)").matches);
    root.dataset.direction = p.direction; root.dataset.theme = dark ? "dark" : "light";
    root.dataset.contrast = p.contrast; root.dataset.motion = reduced ? "reduced" : "full";
    root.style.colorScheme = dark ? "dark" : "light";
    const tokens = appearanceTokens(p, dark);
    Object.entries(tokens).forEach(([name, value]) => root.style.setProperty(name, value));
    document.querySelectorAll('meta[name="theme-color"]').forEach(meta => meta.setAttribute("content", tokens["--ink"]));
    window.dispatchEvent(new Event("cafe:appearance"));
  }
  function readAppearance(): AppearancePreferences {
    try {
      const saved = localStorage.getItem(APPEARANCE_KEY);
      if (saved) return normalizeAppearance(JSON.parse(saved));
      const direction = sessionStorage.getItem("philosopher-cafe-direction");
      const brightness = sessionStorage.getItem("philosopher-cafe-brightness");
      return normalizeAppearance({ direction, brightness: brightness === null ? 100 : Number(brightness),
        theme: direction === "nocturnal" ? "dark" : "light" });
    } catch { return { ...DEFAULT_APPEARANCE }; }
  }
  return { APPEARANCE_KEY, DEFAULT_APPEARANCE, normalizeAppearance, oklchHex, appearanceTokens, applyAppearance, readAppearance };
}

export const { APPEARANCE_KEY, DEFAULT_APPEARANCE, normalizeAppearance, oklchHex, appearanceTokens, applyAppearance, readAppearance } = createAppearance();
export const APPEARANCE_BOOTSTRAP = `(()=>{const a=(${createAppearance.toString()})();a.applyAppearance(a.readAppearance())})();`;
