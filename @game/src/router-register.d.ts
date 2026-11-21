import type { ServerHost } from "~/server/type/ServerHost";
import type { ServerRequestContext } from "~/server/type/ServerRequestContext";
import type { GameLocalBackend } from "~/server/service/GameLocalBackend";
import type { Router } from "@tanstack/react-router";
import type { routeTree } from "./routeTree.gen";

declare module "srvx" {
	interface ServerRequestContext {
		readonly serverHost?: ServerHost<GameLocalBackend>;
	}
}

declare module "@tanstack/router-core" {
	interface Register {
		server: {
			requestContext: ServerRequestContext<GameLocalBackend> | undefined;
		};
		router: Router<typeof routeTree, "never", false>;
	}
}
