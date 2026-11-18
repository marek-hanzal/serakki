import { Effect, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { loadGameDirectoryFx } from "~/game-catalog/fx/loadGameDirectoryFx";
import { readLastPackageIdFx } from "~/installed-game/fx/readLastPackageIdFx";
import { preloadLauncherHeroFx } from "~/launcher/fx/preloadLauncherHeroFx";
import type { LoadedGameDirectoryResource } from "~/game-catalog/type/LoadedGameDirectoryResource";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

interface PrepareLauncherHeroProps {
	readonly fallbackUrl: string;
}

interface PreparedLauncherHero {
	readonly url: string;
}

const readHeroResourceFx = Effect.fn("prepareLauncherHeroFx.readResourceFx")(function* (payload: {
	readonly config: Pick<GameConfigSchema.Type, "resources">;
	readonly resources: ReadonlyArray<LoadedGameDirectoryResource>;
}) {
	const resourceUid = payload.config.resources.hero;
	const resource = payload.resources.find((candidate) => candidate.uid === resourceUid);
	if (resource === undefined) {
		return yield* Effect.fail(new Error(`Game Hero resource ${resourceUid} is unavailable.`));
	}
	return resource;
});

/** Resolves and decodes the preferred package Hero; only a sole typed failure permits fallback. */
export const prepareLauncherHeroFx = Effect.fn("prepareLauncherHeroFx")(
	({ fallbackUrl }: PrepareLauncherHeroProps) =>
		Effect.gen(function* () {
			const packageId = yield* readLastPackageIdFx();
			if (packageId === null) {
				return {
					url: fallbackUrl,
				} satisfies PreparedLauncherHero;
			}
			const loaded = yield* loadGameDirectoryFx({
				packageId,
			});
			const resource = yield* readHeroResourceFx(loaded.payload);
			return {
				url: resource.url,
			} satisfies PreparedLauncherHero;
		}).pipe(
			Effect.flatMap((candidate) =>
				preloadLauncherHeroFx({
					url: candidate.url,
				}).pipe(Effect.as(candidate)),
			),
			Effect.catchCause((cause) =>
				Option.isNone(readExactCauseFailureFn(cause))
					? Effect.failCause(cause)
					: preloadLauncherHeroFx({
							url: fallbackUrl,
						}).pipe(
							Effect.as({
								url: fallbackUrl,
							} satisfies PreparedLauncherHero),
						),
			),
		),
);
