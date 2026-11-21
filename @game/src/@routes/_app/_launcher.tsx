import { createFileRoute, redirect } from "@tanstack/react-router";
import { Effect } from "effect";
import { match } from "ts-pattern";

import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

/**
 * Launcher pages must not silently replace an active Game. Funnel every such
 * request through the route-owned leave action so save/release completes before
 * the requested launcher destination mounts. Admitted Game operations settle
 * before the route reads the Game. Settings is the deliberate exception:
 * the in-game menu reuses that route while the Game stays published.
 */
export const Route = createFileRoute("/_app/_launcher")({
	beforeLoad: async ({ abortController, context, matches }) => {
		const isSettings = matches.some((route) => route.routeId === "/_app/_launcher/settings");
		const state = await context.rendererRuntime.runPromise(
			GameEngineResourceFx.pipe(
				Effect.flatMap((service) => (isSettings ? service.currentFx : service.settledFx)),
			),
			{
				signal: abortController.signal,
			},
		);
		if (state._tag === "Broken") throw state.error;
		if (isSettings || state._tag !== "Active") return;
		throw redirect({
			to: "/game/$packageId/action/leave",
			params: {
				packageId: state.resource.game.directory.packageId,
			},
			search: match(matches.at(-1)?.routeId)
				.with("/_app/_launcher/about", () => ({
					destination: "about" as const,
				}))
				.with("/_app/_launcher/games", () => ({
					destination: "games" as const,
				}))
				.otherwise(() => ({
					destination: "main-menu" as const,
				})),
			replace: true,
		});
	},
});
