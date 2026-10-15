import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./_route";
export function getRouter() {
	return createRouter({
		routeTree,
		basepath: "/board-demo/",
		trailingSlash: "always",
		defaultPendingComponent: () => <div>The world is waking up…</div>,
	});
}
