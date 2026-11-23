import { Effect, SubscriptionRef } from "effect";
import * as Atom from "effect/reactivity/Atom";
import type { LauncherStartup } from "~/launcher/type/LauncherStartup";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { CheatAvailabilityAtom } from "~/settings/atom/CheatAvailabilityAtom";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";
import { LauncherCheatAvailabilityReadyAtom } from "~/launcher/atom/LauncherCheatAvailabilityReadyAtom";

/** Completes the cheat preference readiness gate exactly once. */
const applyLauncherCheatAvailabilityHydrationFx = Effect.fn(
	"applyLauncherCheatAvailabilityHydrationFx",
)((available: boolean) =>
	Effect.uninterruptible(
		Effect.gen(function* () {
			if (yield* Atom.get(LauncherCheatAvailabilityReadyAtom)) return;
			yield* Atom.set(CheatAvailabilityAtom, available);
			yield* Atom.set(LauncherCheatAvailabilityReadyAtom, true);
		}),
	),
);

/**
 * Game's launcher branch: hydrates cheat availability and selects the default installed package.
 * A plain generator keeps startup Causes unannotated for the route boundary that raises them.
 */
export const prepareGameLauncherStartupFx = () =>
	Effect.gen(function* () {
		const catalog = yield* GameDirectoryCatalog;
		const cheatAvailabilityFx = PlayerPreferences.pipe(
			Effect.flatMap((preferences) => preferences.readFx),
			Effect.map((preferences) => preferences.cheats),
			Effect.tap(applyLauncherCheatAvailabilityHydrationFx),
		);
		const catalogFx = catalog.refreshFx.pipe(
			Effect.andThen(SubscriptionRef.get(catalog.state)),
			Effect.flatMap((state) =>
				state.type === "ready"
					? Effect.succeed(state.games.find((game) => game.isDefault)?.packageId ?? null)
					: Effect.fail(
							new Error("GameDirectory catalog did not publish a ready snapshot."),
						),
			),
		);
		const { defaultPackageId } = yield* Effect.all(
			{
				defaultPackageId: catalogFx,
				cheatsAvailable: cheatAvailabilityFx,
			},
			{
				concurrency: "unbounded",
			},
		);
		return {
			defaultPackageId,
		} satisfies LauncherStartup.Result;
	});
