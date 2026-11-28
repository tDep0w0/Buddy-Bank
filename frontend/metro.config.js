// metro.config.js
const { getDefaultConfig } = require("expo/metro-config");

module.exports = (async () => {
  // Start from Expo's full default config, then only adjust SVG/WASM handling.
  const config = getDefaultConfig(__dirname);

  config.resolver.assetExts = config.resolver.assetExts.filter(
    (ext) => ext !== "svg",
  );
  if (!config.resolver.assetExts.includes("wasm")) {
    config.resolver.assetExts.push("wasm");
  }
  config.resolver.sourceExts = [...config.resolver.sourceExts, "svg"];
  config.transformer.babelTransformerPath = require.resolve(
    "react-native-svg-transformer/expo",
  );

  return config;
})();
