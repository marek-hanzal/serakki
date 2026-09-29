import { createFileRoute, redirect } from "@tanstack/react-router";
import { Effect } from "effect";
import { match } from "ts-pattern";

import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

/**
 * Launcher pages must not silently replace an active Game. Funnel every such
 * request through the route-owned leave action so save/release completes before
 * the requested launcher destination mounts. Settings is the deliberate
 * exception: the in-game menu reuses that route while the Game stays published.
 */
export const Route = createFileRoute("/_launcher")({
	beforeLoad: ({ context, matches }) => {
		const resource = context.rendererRuntime.runSync(
			GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
		);
		if (resource === null || matches.some((route) => route.routeId === "/_launcher/settings"))
			return;
		throw redirect({
			to: "/game/$packageId/action/leave",
			params: {
				packageId: resource.game.serapack.packageId,
			},
			search: match(matches.at(-1)?.routeId)
				.with("/_launcher/about", () => ({
					destination: "about" as const,
				}))
				.with("/_launcher/serapacks", () => ({
					destination: "serapacks" as const,
				}))
				.otherwise(() => ({
					destination: "main-menu" as const,
				})),
			replace: true,
		});
	},
});
