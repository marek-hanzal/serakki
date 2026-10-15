import { serve } from "@hono/node-server";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import { Effect } from "effect";
import { resolve } from "node:path";
import { z } from "zod";
import { createStaticFrontendFx } from "../fx/createStaticFrontendFx";

const target = z
	.enum([
		"site",
		"my",
		"game",
		"studio",
	])
	.parse(process.argv[2]);
const directory = z.string().min(1).parse(process.argv[3]);
const port = z.coerce.number().int().min(1).max(65535).parse(process.argv[4]);

Effect.gen(function* () {
	const app = yield* createStaticFrontendFx({
		target,
		directory: resolve(directory),
	});
	yield* Effect.acquireRelease(
		Effect.sync(() =>
			serve(
				{
					fetch: app.fetch,
					hostname: "127.0.0.1",
					port,
				},
				() => console.log(`Serakki ${target}: http://127.0.0.1:${port}`),
			),
		),
		(server) =>
			Effect.promise(() => new Promise<void>((resolveFn) => server.close(() => resolveFn()))),
	);
	yield* Effect.never;
}).pipe(Effect.scoped, NodeRuntime.runMain);
