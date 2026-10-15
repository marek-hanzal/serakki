import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { createServerEntry } from "@tanstack/react-start/server-entry";
import { configureApplicationServerFn } from "~/application-backend/layer/CloudLayer";

declare const __SERAKKI_PUBLICATION_JSON__: string;
declare const __SERAKKI_PUBLICATION_HASH__: string;
configureApplicationServerFn({
	publication: JSON.parse(__SERAKKI_PUBLICATION_JSON__),
	publicationHash: __SERAKKI_PUBLICATION_HASH__,
});
/** Start owns both typed RPC and concrete protocol routes. Host capabilities never depend on the requested URL. */
export default createServerEntry({
	fetch: createStartHandler(defaultStreamHandler),
});
