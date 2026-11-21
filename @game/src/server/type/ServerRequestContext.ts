import type { ServerHost } from "~/server/type/ServerHost";

/** Each application registers this context with its own backend for srvx and Start in its router-register. */
export interface ServerRequestContext<Local> {
	readonly serverHost?: ServerHost<Local>;
}
