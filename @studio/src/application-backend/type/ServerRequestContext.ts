import type {} from "srvx";
import type { ServerHost } from "~studio/application-backend/type/ServerHost";

export interface ServerRequestContext {
	readonly serverHost?: ServerHost;
}

declare module "srvx" {
	interface ServerRequestContext {
		readonly serverHost?: ServerHost;
	}
}
