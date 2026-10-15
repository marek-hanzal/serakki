import type { Router } from "@tanstack/react-router";
import type { routeTree } from "~/_route";

/** The native configured route type is shared without importing its document activation owner. */
export type SerakkiRouter = Router<typeof routeTree, "never", false>;

declare module "@tanstack/react-router" {
	interface Register {
		router: SerakkiRouter;
	}
}
