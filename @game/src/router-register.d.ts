import type { ServerRequestContext as ApplicationRequestContext } from "~/server/type/ServerRequestContext";
import type { GameLocalBackend } from "~/server/service/GameLocalBackend";
import type { Router } from "@tanstack/react-router";
import type { routeTree } from "./routeTree.gen";

declare module "srvx" {
	interface ServerRequestContext {
		readonly serverHost?: ApplicationRequestContext<GameLocalBackend>["serverHost"];
	}
}

declare module "@tanstack/router-core" {
	interface Register {
		server: {
			requestContext: ApplicationRequestContext<GameLocalBackend> | undefined;
		};
		router: Router<typeof routeTree, "never", false>;
	}
}
