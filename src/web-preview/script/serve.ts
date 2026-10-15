import { Effect } from "effect";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { serve } from "@hono/node-server";
import { resolve } from "node:path";
import { createWebPreviewFx } from "../fx/createWebPreviewFx";

Effect.gen(function* () {
	const app = yield* createWebPreviewFx(resolve(".out/web/preview"));
	yield* Effect.acquireRelease(
		Effect.sync(() =>
			serve({
				fetch: app.fetch,
				hostname: "0.0.0.0",
				port: 8080,
			}),
		),
		(server) =>
			Effect.promise(() => new Promise<void>((resolveFn) => server.close(() => resolveFn()))),
	);
	yield* Effect.never;
}).pipe(Effect.scoped, NodeRuntime.runMain);
