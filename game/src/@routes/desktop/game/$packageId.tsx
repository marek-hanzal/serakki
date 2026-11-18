import { PackageRouteParamsSchema } from "~/application-shell/schema/PackageRouteParamsSchema";
import { GameLanguageProvider } from "~/game-language/ui/GameLanguageProvider";
import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, Outlet, redirect, useMatch } from "@tanstack/react-router";
import { Effect } from "effect";

import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { PackageGameEngineProvider } from "~/game-presentation/ui/PackageGameEngineProvider";
import { GameCriticalFailureBoundary } from "~/game-presentation/ui/GameCriticalFailureBoundary";
import type { PackageGameEngine } from "~/installed-game/type/PackageGameEngine";
import type { InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";

/**
 * Publishes one exact Game resource to all descendants and rejects stale package
 * URLs. Ordinary game routes require a usable resource. Controlled exit instead
 * claims the close-claimed resource because final save/disposal must remain
 * reachable after normal scene use has been intentionally forbidden.
 */
export const Route = createFileRoute("/desktop/game/$packageId")({
	params: {
		parse: PackageRouteParamsSchema.decode,
		stringify: PackageRouteParamsSchema.encode,
	},
	beforeLoad: async ({
		abortController,
		context,
		matches,
		params,
	}): Promise<{
		readonly gameEngine: PackageGameEngine;
		readonly gameEngineResource: InstalledGameEngineResource;
	}> => {
		const controlledClose = matches.some(
			(route) => route.routeId === "/desktop/game/$packageId/action/exit",
		);
		const resource = await context.rendererRuntime.runPromise(
			GameEngineResourceFx.pipe(
				Effect.flatMap((service) =>
					controlledClose ? service.claimForCloseFx : service.admitCurrentFx,
				),
			),
			{
				signal: abortController.signal,
			},
		);
		if (resource === null || resource.game.directory.packageId !== params.packageId) {
			if (controlledClose) {
				throw new Error("Controlled exit does not own the requested Game.");
			}
			throw redirect({
				to: "/desktop/enter-game/$packageId",
				params,
				replace: true,
			});
		}
		if (!controlledClose) resource.assertUsableFn();
		return {
			gameEngine: resource.game,
			gameEngineResource: resource,
		};
	},
	component: createClientOnlyFn(() => {
		const { gameEngine, gameEngineResource } = Route.useRouteContext();
		const controlledClose =
			useMatch({
				from: "/desktop/game/$packageId/action/exit",
				shouldThrow: false,
				select: () => true,
			}) ?? false;
		return (
			<GameLanguageProvider>
				<GameCriticalFailureBoundary
					resource={gameEngineResource}
					controlledClose={controlledClose}
				>
					<PackageGameEngineProvider
						key={gameEngine.diagnosticSessionId}
						game={gameEngine}
					>
						<Outlet />
					</PackageGameEngineProvider>
				</GameCriticalFailureBoundary>
			</GameLanguageProvider>
		);
	}),
});
