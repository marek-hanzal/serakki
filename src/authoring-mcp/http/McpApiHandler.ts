import { Effect } from "effect";

export interface McpApiHandler {
	readonly fetchFn: (request: Request) => Response | Promise<Response>;
}

// Electron main and the bundled Start server have separate module graphs in one Node process.
const key = Symbol.for("serakki.authoring-mcp.api-handler");

export const installMcpApiHandlerFx = (handler: McpApiHandler) =>
	Effect.sync(() => {
		Reflect.set(globalThis, key, handler);
		return () => {
			if (Reflect.get(globalThis, key) === handler) Reflect.deleteProperty(globalThis, key);
		};
	});

export const readMcpApiHandlerFx = Effect.sync((): McpApiHandler | undefined =>
	Reflect.get(globalThis, key),
);
