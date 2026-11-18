import { createFileRoute, redirect } from "@tanstack/react-router";
import { Effect } from "effect";

import { readActionRouteFailureFn } from "~/application-shell/fn/readActionRouteFailureFn";
import { runActionRouteFx } from "~/application-shell/fx/runActionRouteFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

export const Route = createFileRoute("/desktop/game/$packageId/action/reset")({
	loader: async ({ abortController: { signal }, context, params }) => {
		const completed = await context.rendererRuntime.runPromiseExit(
			runActionRouteFx(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) =>
						service.resetFx({
							resource: context.gameEngineResource,
						}),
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
			to: "/desktop/enter-game/$packageId",
			params,
			replace: true,
		});
	},
	pendingMs: Infinity,
});
