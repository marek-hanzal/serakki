import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { createServerEntry } from "@tanstack/react-start/server-entry";
/** Start owns both typed RPC and concrete protocol routes. Host capabilities never depend on the requested URL. */
export default createServerEntry({
	fetch: createStartHandler(defaultStreamHandler),
});
