import { expect, it } from "@effect/vitest";
import { Cause, Effect, Exit, Fiber, Option } from "effect";
import { TestClock } from "effect/testing";
import { vi } from "vitest";
import { readHttpPackCatalogFx } from "~/pack-catalog/fx/readHttpPackCatalogFx";
import { PackCatalogError } from "~/pack-catalog/error/PackCatalogError";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";

const rpc = vi.hoisted(() => ({
	readFn: vi.fn<(input: { readonly signal: AbortSignal }) => Promise<PackCatalogSchema.Type>>(),
}));
vi.mock("~/pack-catalog/serverfn/PackCatalogServerFns", () => ({
	packCatalogFn: rpc.readFn,
}));

it.effect(
	"keeps a healthy multi-step catalog projection alive beyond one object deadline but bounds and aborts a stalled request",
	() =>
		Effect.gen(function* () {
			const catalog: PackCatalogSchema.Type = {
				url: "https://community.example.test/",
				channel: "community",
				games: [],
			};
			let signal: AbortSignal | undefined;
			let settleFn: ((value: PackCatalogSchema.Type) => void) | undefined;
			rpc.readFn.mockImplementation(
				(input) =>
					new Promise((resolve, reject) => {
						signal = input.signal;
						settleFn = resolve;
						input.signal.addEventListener("abort", () => reject(input.signal.reason), {
							once: true,
						});
					}),
			);
			const readFx = readHttpPackCatalogFx({
				url: catalog.url,
				fetchFn: vi.fn<typeof fetch>(),
			});
			const healthy = yield* readFx.pipe(Effect.forkChild);
			yield* TestClock.adjust("12 seconds");
			expect(signal?.aborted).toBe(false);
			settleFn?.(catalog);
			expect(yield* Fiber.join(healthy)).toEqual(catalog);

			const stalled = yield* readFx.pipe(Effect.exit, Effect.forkChild);
			yield* TestClock.adjust("30 seconds");
			const exit = yield* Fiber.join(stalled);
			expect(signal?.aborted).toBe(true);
			expect(Exit.isFailure(exit)).toBe(true);
			if (Exit.isFailure(exit)) {
				const failure = Cause.findErrorOption(exit.cause);
				expect(Option.isSome(failure) && failure.value instanceof PackCatalogError).toBe(
					true,
				);
				expect(Option.isSome(failure) ? failure.value.reason : undefined).toBe(
					"unavailable",
				);
			}
		}),
);
