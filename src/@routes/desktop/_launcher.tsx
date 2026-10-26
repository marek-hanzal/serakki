import { Outlet } from "@tanstack/react-router";
import { GameLanguageProvider } from "~/game-language/ui/GameLanguageProvider";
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
export const Route = createFileRoute("/desktop/_launcher")({
	component: () => (
		<GameLanguageProvider>
			<Outlet />
		</GameLanguageProvider>
	),
	beforeLoad: ({ context, matches }) => {
		const resource = context.rendererRuntime.runSync(
			GameEngineResourceFx.pipe(Effect.flatMap((service) => service.currentFx)),
		);
		if (
			resource === null ||
			matches.some((route) => route.routeId === "/desktop/_launcher/settings")
		)
			return;
		throw redirect({
			to: "/desktop/game/$packageId/action/leave",
			params: {
				packageId: resource.game.directory.packageId,
			},
			search: match(matches.at(-1)?.routeId)
				.with("/desktop/_launcher/about", () => ({
					destination: "about" as const,
				}))
				.with("/desktop/_launcher/games", () => ({
					destination: "games" as const,
				}))
				.otherwise(() => ({
					destination: "main-menu" as const,
				})),
			replace: true,
		});
	},
});
