import type {} from "srvx";
import type { ServerHost } from "~/application-backend/type/ServerHost";

export interface ServerRequestContext {
	readonly serverHost?: ServerHost;
}

declare module "srvx" {
	interface ServerRequestContext {
		readonly serverHost?: ServerHost;
	}
}

declare module "@tanstack/router-core" {
	interface Register {
		server: {
			requestContext: ServerRequestContext | undefined;
		};
	}
}
