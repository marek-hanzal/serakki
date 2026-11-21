import { createFileRoute, redirect } from "@tanstack/react-router";
import { Effect } from "effect";

import { readActionRouteFailureFn } from "~/application-shell/fn/readActionRouteFailureFn";
import { waitForActiveViewTransitionFx } from "~/application-shell/fx/waitForActiveViewTransitionFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

export const Route = createFileRoute("/_app/game/$packageId/action/reset")({
	loader: async ({ abortController: { signal }, context, params }) => {
		const completed = await context.rendererRuntime.runPromiseExit(
			waitForActiveViewTransitionFx().pipe(
				Effect.andThen(
					GameEngineResourceFx.pipe(
						Effect.flatMap((service) =>
							service.resetFx({
								resource: context.gameEngineResource,
							}),
						),
					),
				),
			),
			{
				signal,
			},
		);
		const failure = readActionRouteFailureFn(completed, signal.aborted, signal.reason);
		if (failure !== null) {
			if (failure.type === "aborted") throw failure.error;
			throw context.gameEngineResource.markCriticalFailureFn("game-reset", failure.error);
		}
		throw redirect({
			to: "/enter-game/$packageId",
			params,
			replace: true,
		});
	},
	pendingMs: Infinity,
});
