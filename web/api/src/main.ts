import { Layer, ManagedRuntime } from "effect";
import { createHostedApiFx } from "./fx/createHostedApiFx";

declare const __SERAKKI_PUBLICATION_JSON__: string;
declare const __SERAKKI_PUBLICATION_HASH__: string;

const runtime = ManagedRuntime.make(Layer.empty);
const app = runtime.runSync(
	createHostedApiFx({
		publication: JSON.parse(__SERAKKI_PUBLICATION_JSON__),
		publicationHash: __SERAKKI_PUBLICATION_HASH__,
		runPromiseFn: (operation, options) => runtime.runPromise(operation, options),
	}),
);

export default app;
