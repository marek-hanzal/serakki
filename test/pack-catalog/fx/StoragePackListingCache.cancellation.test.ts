import { GetObjectCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { it } from "@effect/vitest";
import { Deferred, Effect, Exit, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { afterEach, expect, vi } from "vitest";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { createStoragePackCatalogFx } from "~/pack-catalog/fx/createStoragePackCatalogFx";
import * as CloudOperation from "~/application-backend/fx/measureCloudOperationFx";

afterEach(() => {
	vi.restoreAllMocks();
});

it.effect(
	"shares an in-flight listing, keeps it for a remaining reader, and restarts after every reader cancels",
	() =>
		Effect.gen(function* () {
			const signals: AbortSignal[] = [];
			const secondLookup = yield* Deferred.make<void>();
			let lookups = 0;
			const measureFx = CloudOperation.measureCloudOperationFx;
			vi.spyOn(CloudOperation, "measureCloudOperationFx").mockImplementation(
				(operation, self, metadata) =>
					measureFx(
						operation,
						operation === "bunny.listing"
							? Effect.sync(() => ++lookups).pipe(
									Effect.tap((count) =>
										count === 2
											? Deferred.succeed(secondLookup, undefined)
											: Effect.void,
									),
									Effect.andThen(self),
								)
							: self,
						metadata,
					),
			);
			let gate = yield* Deferred.make<void>();
			let started = yield* Deferred.make<void>();
			vi.spyOn(S3Client.prototype, "send").mockImplementation(
				async (command: unknown, options: unknown) => {
					if (command instanceof GetObjectCommand)
						return {
							Body: {
								transformToWebStream: () =>
									new Blob([
										JSON.stringify({
											serakki: SerakkiAppVersion,
											channel: "public",
										}),
									]).stream(),
							},
						};
					if (
						// biome-ignore lint/plugin/review-long-condition: The fake S3 client admits only listing calls carrying a real AbortSignal so the test observes cancellation.
						!(command instanceof ListObjectsV2Command) ||
						typeof options !== "object" ||
						options === null ||
						!("abortSignal" in options) ||
						!(options.abortSignal instanceof AbortSignal)
					)
						throw new Error("Missing listing cancellation signal.");
					signals.push(options.abortSignal);
					return Effect.runPromise(
						Deferred.succeed(started, undefined).pipe(
							Effect.andThen(Deferred.await(gate)),
							Effect.as({
								CommonPrefixes: [],
							}),
						),
						{
							signal: options.abortSignal,
						},
					);
				},
			);
			const catalog = yield* createStoragePackCatalogFx([
				{
					url: "https://public.example.test",
					endpoint: "https://storage.example.test",
					region: "de",
					bucket: "bucket",
					key: "fixture-readonly-password",
				},
			]);
			const first = yield* catalog
				.readFx("https://public.example.test")
				.pipe(Effect.forkChild);
			yield* Deferred.await(started);
			const second = yield* catalog
				.readFx("https://public.example.test")
				.pipe(Effect.forkChild);
			yield* Deferred.await(secondLookup);
			yield* Effect.yieldNow;
			yield* Fiber.interrupt(first);
			expect(signals).toHaveLength(1);
			expect(signals[0]?.aborted).toBe(false);
			yield* Deferred.succeed(gate, undefined);
			expect((yield* Fiber.join(second)).games).toEqual([]);
			yield* TestClock.adjust("1 hour");
			gate = yield* Deferred.make<void>();
			started = yield* Deferred.make<void>();
			const cancelled = yield* catalog
				.readFx("https://public.example.test")
				.pipe(Effect.forkChild);
			yield* Deferred.await(started);
			yield* Fiber.interrupt(cancelled);
			expect(Exit.hasInterrupts(yield* Fiber.await(cancelled))).toBe(true);
			expect(signals).toHaveLength(2);
			expect(signals[1]?.aborted).toBe(true);
			yield* Deferred.succeed(gate, undefined);
			expect((yield* catalog.readFx("https://public.example.test")).games).toEqual([]);
			expect(signals).toHaveLength(3);
		}).pipe(Effect.scoped),
);
