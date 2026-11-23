import { SerakkiBuild } from "~/edition/constant/SerakkiBuild";

/** The edition's bundled launcher Hero; Studio has no edition and gets the `game` artwork. */
export const LauncherHeroAsset = {
	url: SerakkiBuild.mode === "mini" ? "/mini-hero.png" : "/hero.png",
} as const;
