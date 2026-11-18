import type { Router } from "@tanstack/react-router";
import type { routeTree } from "./_route";

declare module "@tanstack/router-core" {
	interface Register {
		router: Router<typeof routeTree, "never", false>;
	}
}
