import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

export const Route = createFileRoute("/my/game/$packageId/board")({
	component: lazyRouteComponent(
		createClientOnlyFn(() => import("~/cloud-game/ui/HostedGameBoard")),
		"HostedGameBoard",
	),
});
