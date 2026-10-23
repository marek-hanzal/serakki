import type { ServerHost } from "~/application-backend/type/ServerHost";

export interface ServerRequestContext {
	readonly serverHost?: ServerHost;
	readonly cloudRequestId?: string;
}

declare module "srvx" {
	interface ServerRequestContext {
		readonly serverHost?: ServerHost;
	}
}

declare module "@tanstack/react-start" {
	interface Register {
		server: {
			requestContext: ServerRequestContext | undefined;
		};
	}
}
