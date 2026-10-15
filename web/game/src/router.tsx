import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./_route";

// TanStack owns native path recognition, exact parameter decoding and typed navigation.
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
