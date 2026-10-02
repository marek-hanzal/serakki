import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { SerakkiBuild } from "./SerakkiBuild";

export const SerakkiWindowTitle = `Serakki${SerakkiBuild.SERAKKI_MODE === "mini" ? " Mini" : ""} v${SerakkiAppVersion}`;
