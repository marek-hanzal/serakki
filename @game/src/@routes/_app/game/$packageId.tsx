import { PackageRouteParamsSchema } from "~/routing/schema/PackageRouteParamsSchema";
import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { Effect } from "effect";

import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { GameEngineContext } from "~/game-presentation/context/GameEngineContext";
import { PackageGameEngineContext } from "~/game-presentation/context/PackageGameEngineContext";
import { GamePackTranslationProvider } from "~/game-presentation/ui/GamePackTranslationProvider";
import { GameCriticalFailureBoundary } from "~/game-presentation/ui/GameCriticalFailureBoundary";
import type { PackageGameEngine } from "~/installed-game/type/PackageGameEngine";
import type { InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";

/**
 * Publishes one exact usable Game resource to all descendants and rejects stale
 * package URLs. It only reads the lifetime owner's settled state; the owner,
 * not this route, decides when the Game ends.
 */
export const Route = createFileRoute("/_app/game/$packageId")({
	params: {
		parse: PackageRouteParamsSchema.decode,
		stringify: PackageRouteParamsSchema.encode,
	},
	beforeLoad: async ({
		abortController,
		context,
		params,
	}): Promise<{
		readonly gameEngine: PackageGameEngine;
		readonly gameEngineResource: InstalledGameEngineResource;
	}> => {
		const state = await context.rendererRuntime.runPromise(
			GameEngineResourceFx.pipe(Effect.flatMap((service) => service.settledFx)),
			{
				signal: abortController.signal,
			},
		);
		if (state._tag === "Broken") throw state.error;
		if (state._tag !== "Active" || state.resource.game.directory.packageId !== params.packageId)
			throw redirect({
				to: "/enter-game/$packageId",
				params,
				replace: true,
			});
		state.resource.assertUsableFn();
		return {
			gameEngine: state.resource.game,
			gameEngineResource: state.resource,
		};
	},
	component: createClientOnlyFn(() => {
		const { gameEngine, gameEngineResource } = Route.useRouteContext();
		return (
			<GameCriticalFailureBoundary resource={gameEngineResource}>
				{/* The installed-package capability is published alongside shared gameplay. */}
				<GameEngineContext
					key={gameEngine.diagnosticSessionId}
					value={gameEngine}
				>
					<GamePackTranslationProvider config={gameEngine.config}>
						<PackageGameEngineContext value={gameEngine}>
							<Outlet />
						</PackageGameEngineContext>
					</GamePackTranslationProvider>
				</GameEngineContext>
			</GameCriticalFailureBoundary>
		);
	}),
});
