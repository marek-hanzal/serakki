import type { ServerRequestContext as ApplicationRequestContext } from "~/server/type/ServerRequestContext";
import type { StudioLocalBackend } from "~studio/server/service/StudioLocalBackend";
import type { Router } from "@tanstack/react-router";
import type { routeTree } from "./routeTree.gen";

declare module "srvx" {
	interface ServerRequestContext {
		readonly serverHost?: ApplicationRequestContext<StudioLocalBackend>["serverHost"];
	}
}

declare module "@tanstack/router-core" {
	interface Register {
		server: {
			requestContext: ApplicationRequestContext<StudioLocalBackend> | undefined;
		};
		router: Router<typeof routeTree, "never", false>;
	}
}
