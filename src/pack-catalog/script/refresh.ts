import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { readFileSync } from "node:fs";
import { Cause, Console, Effect, Logger } from "effect";
import { refreshStoragePackCatalogFx } from "../fx/refreshStoragePackCatalogFx";
import { purgePackCatalogFx } from "../fx/purgePackCatalogFx";

Effect.gen(function* () {
	const storage = yield* Effect.try(() => JSON.parse(readFileSync(0, "utf8")));
	const key = process.env.BUNNYNET_API_KEY ?? "";
	if (!key) return yield* Effect.fail(new Error("BUNNYNET_API_KEY is required."));
	const urls = yield* refreshStoragePackCatalogFx(storage);
	yield* purgePackCatalogFx(urls, key);
	for (const url of urls) yield* Console.log(`Published game catalog: ${url}`);
}).pipe(
	Effect.scoped,
	Effect.tapCause((cause) => Console.error(Cause.pretty(cause))),
	Effect.provideService(Logger.LogToStderr, true),
	Effect.provide(NodeServices.layer),
	NodeRuntime.runMain({
		disableErrorReporting: true,
	}),
);
