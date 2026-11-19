import type { ServerRequestContext } from "~studio/application-backend/type/ServerRequestContext";
import type { Router } from "@tanstack/react-router";
import type { routeTree } from "./routeTree.gen";

declare module "@tanstack/router-core" {
	interface Register {
		server: {
			requestContext: ServerRequestContext | undefined;
		};
		router: Router<typeof routeTree, "never", false>;
	}
}
