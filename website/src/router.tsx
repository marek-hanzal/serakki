import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./_route";

// TanStack Start discovers this factory by its prescribed framework name.
export function getRouter() {
	return createRouter({
		routeTree,
		trailingSlash: "always",
	});
}

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof getRouter>;
	}
}
