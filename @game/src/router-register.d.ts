import type { Router } from "@tanstack/react-router";
import type { routeTree } from "./routeTree.gen";

declare module "@tanstack/router-core" {
	interface Register {
		router: Router<typeof routeTree, "never", false>;
	}
}
