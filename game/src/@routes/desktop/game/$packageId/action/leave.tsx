import { createFileRoute, redirect } from "@tanstack/react-router";
import { Effect } from "effect";
import { match } from "ts-pattern";

import { GameLeaveDestinationSchema } from "~/application-shell/schema/GameLeaveDestinationSchema";
import { readActionRouteFailureFn } from "~/application-shell/fn/readActionRouteFailureFn";
import { runActionRouteFx } from "~/application-shell/fx/runActionRouteFx";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

export const Route = createFileRoute("/desktop/game/$packageId/action/leave")({
	validateSearch: GameLeaveDestinationSchema,
	loaderDeps: ({ search }) => search,
	loader: async ({ abortController: { signal }, context, deps }) => {
		const completed = await context.rendererRuntime.runPromiseExit(
			runActionRouteFx(
				GameEngineResourceFx.pipe(
					Effect.flatMap((service) =>
						service.releaseFx({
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
			throw context.gameEngineResource.markCriticalFailureFn("game-leave", failure.error);
		}
		return match(deps)
			.with(
				{
					destination: "about",
				},
				() => {
					throw redirect({
						to: "/desktop/about",
						replace: true,
					});
				},
			)
			.with(
				{
					destination: "games",
				},
				() => {
					throw redirect({
						to: "/desktop/games",
						replace: true,
					});
				},
			)
			.with(
				{
					destination: "main-menu",
				},
				() => {
					throw redirect({
						to: "/desktop/main-menu",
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
						to: "/desktop/enter-game/$packageId",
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
