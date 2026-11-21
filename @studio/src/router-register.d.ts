import type { ServerHost } from "~/server/type/ServerHost";
import type { ServerRequestContext } from "~/server/type/ServerRequestContext";
import type { StudioLocalBackend } from "~studio/server/service/StudioLocalBackend";
import type { Router } from "@tanstack/react-router";
import type { routeTree } from "./routeTree.gen";

declare module "srvx" {
	interface ServerRequestContext {
		readonly serverHost?: ServerHost<StudioLocalBackend>;
	}
}

declare module "@tanstack/router-core" {
	interface Register {
		server: {
			requestContext: ServerRequestContext<StudioLocalBackend> | undefined;
		};
		router: Router<typeof routeTree, "never", false>;
	}
}
