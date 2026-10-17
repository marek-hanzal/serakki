import { expect, it } from "@effect/vitest";
import { Cause, Effect, Exit, Fiber, Option } from "effect";
import { TestClock } from "effect/testing";
import { vi } from "vitest";
import { readHttpPackCatalogFx } from "~/pack-catalog/fx/readHttpPackCatalogFx";
import { PackCatalogError } from "~/pack-catalog/error/PackCatalogError";

const source = "https://community.example.test/";
const catalog = {
	url: source,
	channel: "community",
	games: [],
};

it.effect(
	"reads only the source's public snapshot without credentials and rejects foreign-source data",
	() =>
		Effect.gen(function* () {
			const fetchFn = vi
				.fn<typeof fetch>()
				.mockResolvedValueOnce(Response.json(catalog))
				.mockResolvedValueOnce(
					Response.json({
						...catalog,
						url: "https://other.example.test/",
					}),
				);
			expect(
				yield* readHttpPackCatalogFx({
					url: source,
					fetchFn,
				}),
			).toEqual(catalog);
			expect(fetchFn.mock.calls[0]?.[0]).toBe(`${source}catalog/games.json`);
			expect(fetchFn.mock.calls[0]?.[1]?.credentials).toBe("omit");
			const exit = yield* readHttpPackCatalogFx({
				url: source,
				fetchFn,
			}).pipe(Effect.exit);
			expect(Exit.isFailure(exit)).toBe(true);
		}),
);

it.effect("aborts a stalled static catalog request at its complete body deadline", () =>
	Effect.gen(function* () {
		let signal: AbortSignal | null | undefined;
		const fetchFn = vi.fn<typeof fetch>((_input, init) => {
			signal = init?.signal;
			return new Promise(() => undefined);
		});
		const stalled = yield* readHttpPackCatalogFx({
			url: source,
			fetchFn,
		}).pipe(Effect.exit, Effect.forkChild);
		yield* TestClock.adjust("20 seconds");
		const exit = yield* Fiber.join(stalled);
		expect(signal?.aborted).toBe(true);
		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isFailure(exit)) {
			const failure = Cause.findErrorOption(exit.cause);
			expect(Option.isSome(failure) && failure.value instanceof PackCatalogError).toBe(true);
		}
	}),
);
