import { Effect } from "effect";
import { loadGameDirectoryFx } from "~/game-catalog/fx/loadGameDirectoryFx";
import { preloadLauncherHeroFx } from "~/launcher/fx/preloadLauncherHeroFx";

/** The Hero's resource grant lives until this My document closes. */
export const loadMyHeroFx = Effect.fn("loadMyHeroFx")(function* (packageId: string) {
	const { payload } = yield* loadGameDirectoryFx({
		packageId,
	});
	const hero = payload.resources.find(
		(resource) => resource.uid === payload.config.resources.hero,
	);
	if (hero === undefined) return undefined;
	yield* preloadLauncherHeroFx({
		url: hero.url,
	});
	return hero.url;
});
