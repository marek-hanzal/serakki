import { Effect } from "effect";

export interface ApplicationApiHandler {
	readonly fetchFn: (request: Request) => Response | Promise<Response>;
}

// Electron main and the bundled Start server have separate module graphs in one Node process.
const key = Symbol.for("serakki.application-backend.api-handler");

export const installApplicationApiHandlerFx = (handler: ApplicationApiHandler) =>
	Effect.sync(() => {
		Reflect.set(globalThis, key, handler);
		return () => {
			if (Reflect.get(globalThis, key) === handler) Reflect.deleteProperty(globalThis, key);
		};
	});

export const readApplicationApiHandlerFx = Effect.sync((): ApplicationApiHandler | undefined =>
	Reflect.get(globalThis, key),
);
