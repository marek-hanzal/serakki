import { createFileRoute, redirect } from "@tanstack/react-router";
import { Effect } from "effect";

import { readActionRouteFailureFn } from "~/routing/fn/readActionRouteFailureFn";
import { waitForActiveViewTransitionFx } from "~/routing/fx/waitForActiveViewTransitionFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { holdWhileClosingFx } from "~/installed-game/fx/holdWhileClosingFx";

export const Route = createFileRoute("/_app/game/$packageId/action/reset")({
	loader: async ({ abortController: { signal }, context, params }) => {
		const completed = await context.rendererRuntime.runPromiseExit(
			waitForActiveViewTransitionFx().pipe(
				Effect.andThen(
					holdWhileClosingFx(
						GameEngineResourceFx.pipe(
							Effect.flatMap((service) =>
								service.resetFx(context.gameEngineResource),
							),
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
