import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { SerakkiBuild } from "./SerakkiBuild";

export const SerakkiWindowTitle = `Serakki${SerakkiBuild.mode === "mini" ? " Mini" : ""} v${SerakkiAppVersion}`;
