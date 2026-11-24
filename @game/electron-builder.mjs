import { SerakkiBuild } from "./.out/desktop/build/main/build.mjs";

const mini = SerakkiBuild.mode === "mini";
const name = mini ? "Serakki Mini" : "Serakki";

export default {
  extends: "./electron-builder.yml",
  appId: `dev.serakki.${SerakkiBuild.mode}`,
  productName: name,
  ...(mini ? { directories: { output: ".out/desktop/release/mini" } } : {}),
  extraMetadata: { name: mini ? "serakki-mini" : "serakki" },
  artifactName: `${mini ? "serakki-mini" : "serakki"}-\${arch}.\${ext}`,
  nsis: { shortcutName: name, uninstallDisplayName: name },
};
