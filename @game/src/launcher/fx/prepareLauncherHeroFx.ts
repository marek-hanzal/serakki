import { Effect, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { loadGameDirectoryFx } from "~/game-catalog/fx/loadGameDirectoryFx";
import { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";
import { preloadLauncherHeroFx } from "~/launcher/fx/preloadLauncherHeroFx";
import type { LoadedGameDirectoryResource } from "~/game-catalog/type/LoadedGameDirectoryResource";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { LauncherStartup } from "~/launcher/type/LauncherStartup";

interface PrepareLauncherHeroProps {
	readonly fallbackUrl: string;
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
			const packageId = yield* (yield* LastPlayedPackage).readFx;
			if (packageId === null) {
				return {
					url: fallbackUrl,
				} satisfies LauncherStartup.Hero;
			}
			const loaded = yield* loadGameDirectoryFx({
				packageId,
			});
			const resource = yield* readHeroResourceFx(loaded.payload);
			return {
				url: resource.url,
			} satisfies LauncherStartup.Hero;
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
							} satisfies LauncherStartup.Hero),
						),
			),
		),
);
