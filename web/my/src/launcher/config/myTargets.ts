import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";

/** Build-selected origins keep hosted navigation independent of this document's route state. */
export const myTargets = {
	game: import.meta.env.VITE_SERAKKI_GAME_URL ?? "https://game.dev.serakki.dev",
	studio: import.meta.env.VITE_SERAKKI_STUDIO_URL ?? "https://studio.dev.serakki.dev",
} as const;

export const readGameHrefFn = (packageId: string, newGame = false): string => {
	const search = new URLSearchParams({
		packageId: encodeRouteIdFn(packageId),
	});
	if (newGame) search.set("newGame", "true");
	return `${myTargets.game}/?${search}`;
};

export const readProjectHrefFn = (projectId: string): string =>
	`${myTargets.studio}/?${new URLSearchParams({
		projectId: encodeRouteIdFn(projectId),
	})}`;
