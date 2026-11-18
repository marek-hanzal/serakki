import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";

/** Application-shell fallback shown until package-owned Hero artwork is ready. */
export const LauncherHeroAsset = {
	url: SerakkiBuild.mode === "mini" ? "/mini-hero.png" : "/hero.png",
} as const;
