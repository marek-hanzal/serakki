import { readCurrentGameForEntryFx } from "~/game-onboarding/fx/readCurrentGameForEntryFx";
import { createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { PackageRouteParamsSchema } from "~/routing/schema/PackageRouteParamsSchema";

import { Effect, Exit } from "effect";
import { readActionRouteFailureFn } from "~/routing/fn/readActionRouteFailureFn";
import { GameEntrySearchSchema } from "~/game-onboarding/schema/GameEntrySearchSchema";
import { GameEngineErrorView } from "~/game-presentation/ui/GameEngineErrorView";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { holdWhileClosingFx } from "~/installed-game/fx/holdWhileClosingFx";

/**
 * This action route is the only route-level Game open request; the lifetime
 * owner settles an admitted open even after this loader leaves. Package
 * switches first traverse the current Game's leave route so its presentation
 * retires before the successor opens.
 */
export const Route = createFileRoute("/_app/action/load-game/$packageId")({
	params: {
		parse: PackageRouteParamsSchema.decode,
		stringify: PackageRouteParamsSchema.encode,
	},
	validateSearch: GameEntrySearchSchema,
	loaderDeps: ({ search }) => search,
	beforeLoad: async ({ abortController, context, params, search }) => {
		const resource = await context.rendererRuntime.runPromise(readCurrentGameForEntryFx, {
			signal: abortController.signal,
		});
		if (resource === null) return;
		if (resource.game.directory.packageId === params.packageId) return;
		throw redirect({
			to: "/game/$packageId/action/leave",
			params: {
				packageId: resource.game.directory.packageId,
			},
			search: {
				destination: "game",
				packageId: params.packageId,
				newGame: search.newGame,
			},
			replace: true,
		});
	},
	loader: async ({ abortController, context, params, deps }) => {
		const completed = await context.rendererRuntime.runPromiseExit(
			holdWhileClosingFx(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) =>
						service.openFx({
							packageId: params.packageId,
							// Enter already acknowledged this package's New Game consent.
							fresh: deps.newGame,
						}),
					),
				),
			),
			{
				signal: abortController.signal,
			},
		);
		if (Exit.isFailure(completed))
			throw readActionRouteFailureFn(
				completed,
				abortController.signal.aborted,
				abortController.signal.reason,
			)?.error;
		completed.value.assertUsableFn();
		throw redirect({
			to: "/game/$packageId/board",
			params,
			replace: true,
		});
	},
	pendingMs: Infinity,
	errorComponent: createClientOnlyFn((props: ErrorComponentProps) => {
		const { packageId } = Route.useParams();
		return (
			<GameEngineErrorView
				{...props}
				packageId={packageId}
			/>
		);
	}),
});
