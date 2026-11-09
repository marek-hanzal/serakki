import { Effect, ManagedRuntime } from "effect";
import { CloudLayer } from "~/application-backend/layer/CloudLayer";
import type { CloudHost } from "~/application-backend/type/CloudHost";

/** The server root owns this lazy runtime; routes receive only its execution capability. */
export const createCloudHostFx = Effect.sync((): CloudHost => {
	const runtime = ManagedRuntime.make(CloudLayer);
	return {
		runPromiseFn: (operation, options) => runtime.runPromise(operation, options),
	};
});
