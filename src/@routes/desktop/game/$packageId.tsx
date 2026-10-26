import { GameLanguageProvider } from "~/game-language/ui/GameLanguageProvider";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Result } from "effect";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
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
		parse: ({ packageId }) => ({
			packageId: Result.getOrThrowWith(
				decodeRouteIdFn(packageId),
				(message) => new Error(message),
			),
		}),
		stringify: ({ packageId }) => ({
			packageId: encodeRouteIdFn(packageId),
		}),
	},
	beforeLoad: ({
		context,
		matches,
		params,
	}): {
		readonly gameEngine: PackageGameEngine;
		readonly gameEngineResource: InstalledGameEngineResource;
	} => {
		const controlledClose = matches.some(
			(route) => route.routeId === "/desktop/game/$packageId/action/exit",
		);
		const resource = context.rendererRuntime.runSync(
			GameEngineResourceFx.pipe(
				Effect.flatMap((service) =>
					controlledClose ? service.claimForCloseFx : service.currentFx,
				),
			),
		);
		if (resource === null || resource.game.directory.packageId !== params.packageId) {
			throw redirect({
				to: "/desktop/action/load-game/$packageId",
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
					<PackageGameEngineProvider game={gameEngine}>
						<Outlet />
					</PackageGameEngineProvider>
				</GameCriticalFailureBoundary>
			</GameLanguageProvider>
		);
	}),
});
