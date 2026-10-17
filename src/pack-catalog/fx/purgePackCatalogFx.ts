import { Effect } from "effect";

/** CLI-only account authority purges the exact public snapshot URLs after publication settles. */
export const purgePackCatalogFx = Effect.fn("purgePackCatalogFx")(function* (
	urls: readonly string[],
	bunnynetApiKey: string,
) {
	if (!bunnynetApiKey) return yield* Effect.fail(new Error("BUNNYNET_API_KEY is required."));
	for (const url of urls) {
		yield* Effect.tryPromise(async (signal) => {
			const purge = new URL("https://api.bunny.net/purge");
			purge.searchParams.set("url", url);
			purge.searchParams.set("async", "true");
			purge.searchParams.set("exactPath", "true");
			const response = await fetch(purge, {
				method: "POST",
				redirect: "error",
				headers: {
					AccessKey: bunnynetApiKey,
				},
				signal: AbortSignal.any([
					signal,
					AbortSignal.timeout(30_000),
				]),
			});
			await response.body?.cancel();
			if (!response.ok) throw new Error(`Catalog purge failed (${response.status}): ${url}`);
		});
	}
});
