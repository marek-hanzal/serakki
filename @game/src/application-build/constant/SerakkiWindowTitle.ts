import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { SerakkiBuild } from "./SerakkiBuild";

export const SerakkiWindowTitle = `Serakki${SerakkiBuild.mode === "mini" ? " Mini" : ""} v${SerakkiAppVersion}`;
