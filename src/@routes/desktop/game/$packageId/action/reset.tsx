import { createFileRoute, redirect } from "@tanstack/react-router";
import { Effect } from "effect";

import { runActionRouteFx } from "~/application-shell/fx/runActionRouteFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

export const Route = createFileRoute("/desktop/game/$packageId/action/reset")({
	loader: async ({ context, params }) => {
		try {
			await context.rendererRuntime.runPromise(
				runActionRouteFx(
					GameEngineResourceFx.pipe(
						Effect.flatMap((service) =>
							service.resetFx({
								resource: context.gameEngineResource,
							}),
						),
					),
				),
			);
		} catch (cause) {
			throw context.gameEngineResource.markCriticalFailureFn("game-reset", cause);
		}
		throw redirect({
			to: "/desktop/enter-game/$packageId",
			params,
			replace: true,
		});
	},
	pendingMs: Infinity,
});
