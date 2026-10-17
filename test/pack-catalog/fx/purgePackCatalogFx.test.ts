import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { purgePackCatalogFx } from "~/pack-catalog/fx/purgePackCatalogFx";

const urls = [
	"https://public.example.test/catalog/games.json",
	"https://premium.example.test/catalog/games.json",
];

it("purges only the published exact snapshot URLs with operator authority", async () => {
	const fetchFn = vi.fn<typeof fetch>(async () => new Response(null));
	vi.stubGlobal("fetch", fetchFn);
	await Effect.runPromise(purgePackCatalogFx(urls, "fixture-bunny-key"));
	expect(fetchFn).toHaveBeenCalledTimes(2);
	for (const [index, [url, options]] of fetchFn.mock.calls.entries()) {
		if (!(url instanceof URL)) throw new Error("Expected purge URL");
		expect(url.origin + url.pathname).toBe("https://api.bunny.net/purge");
		expect(Object.fromEntries(url.searchParams)).toEqual({
			url: urls[index],
			async: "true",
			exactPath: "true",
		});
		expect(options).toMatchObject({
			method: "POST",
			redirect: "error",
			headers: {
				AccessKey: "fixture-bunny-key",
			},
		});
	}
});

it("stops at a rejected purge without retrying or claiming later success", async () => {
	const fetchFn = vi.fn<typeof fetch>(
		async () =>
			new Response(null, {
				status: 503,
			}),
	);
	vi.stubGlobal("fetch", fetchFn);
	await expect(
		Effect.runPromise(purgePackCatalogFx(urls, "fixture-bunny-key")),
	).rejects.toThrow();
	expect(fetchFn).toHaveBeenCalledTimes(1);
});
