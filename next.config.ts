import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Expose the capability only. The compressed references stay server-side.
  env: {
    ...(process.env.CAFE_PRIVATE_CAST ? { NEXT_PUBLIC_CAFE_CAST: "1", NEXT_PUBLIC_CAFE_HOSTED_VOICE: "1" } : {}),
    NEXT_PUBLIC_CAFE_FLASH: process.env.CAFE_BACKEND === "deepseek-flash" ? "1" : "0",
    NEXT_PUBLIC_CAFE_VISION: process.env.CAFE_BACKEND === "anthropic" && process.env.ANTHROPIC_API_KEY ? "1" : "0",
  },
  devIndicators: false,
  serverExternalPackages: ["onnxruntime-web"],
  // Regression runs can isolate Next's transient output from another local server.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // Next traces the JS import but cannot infer the two runtime assets loaded by ONNX.
  outputFileTracingIncludes: {
    "/api/chat": ["./data/index.json", "./data/encoder/*",
      "./node_modules/@node-llama-cpp/linux-x64/bins/linux-x64/*",
      "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm",
      "./node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs"],
    "/api/**": ["./data/index.json"],
  },
};

export default nextConfig;
