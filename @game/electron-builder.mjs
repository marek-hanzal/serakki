import { SerakkiBuild } from "./.out/desktop/build/main/build.mjs";

const mini = SerakkiBuild.mode === "mini";
const name = mini ? "Serakki Mini" : "Serakki";
const release = process.env.SERAKKI_RELEASE === "true";

export default {
  extends: "./electron-builder.yml",
  appId: `dev.serakki.${SerakkiBuild.mode}`,
  productName: name,
  extraMetadata: { name: mini ? "serakki-mini" : "serakki" },
  artifactName: `${mini ? "serakki-mini" : "serakki"}-\${arch}.\${ext}`,
  nsis: { shortcutName: name, uninstallDisplayName: name },
  mac: {
    identity: release ? "Marek Hanzal (4PC33M37YA)" : null,
    hardenedRuntime: release,
    forceCodeSigning: release,
    notarize: false,
    entitlements: "resources/entitlements.mac.plist",
    entitlementsInherit: "resources/entitlements.mac.inherit.plist",
  },
};
