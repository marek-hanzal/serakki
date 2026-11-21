import { createFileRoute, redirect } from "@tanstack/react-router";
import { Effect } from "effect";
import { match, P } from "ts-pattern";

import { GameLeaveDestinationSchema } from "~/application-shell/schema/GameLeaveDestinationSchema";
import { readActionRouteFailureFn } from "~/application-shell/fn/readActionRouteFailureFn";
import { waitForActiveViewTransitionFx } from "~/application-shell/fx/waitForActiveViewTransitionFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

export const Route = createFileRoute("/_app/game/$packageId/action/leave")({
	validateSearch: GameLeaveDestinationSchema,
	loaderDeps: ({ search }) => search,
	loader: async ({ abortController: { signal }, context, deps }) => {
		const completed = await context.rendererRuntime.runPromiseExit(
			waitForActiveViewTransitionFx().pipe(
				Effect.andThen(
					GameEngineResourceFx.pipe(
						Effect.flatMap((service) =>
							service.releaseFx({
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
			throw context.gameEngineResource.markCriticalFailureFn("game-leave", failure.error);
		}
		return match(deps)
			.with(
				{
					destination: P.union("about", "games", "main-menu"),
				},
				({ destination }) => {
					throw redirect({
						to: `/${destination}`,
						replace: true,
					});
				},
			)
			.with(
				{
					destination: "game",
				},
				({ packageId, newGame }) => {
					throw redirect({
						to: "/enter-game/$packageId",
						params: {
							packageId,
						},
						search: {
							newGame,
						},
						replace: true,
					});
				},
			)
			.exhaustive();
	},
	pendingMs: Infinity,
});
