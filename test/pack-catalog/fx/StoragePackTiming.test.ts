import { S3Client } from "@aws-sdk/client-s3";
import { it } from "@effect/vitest";
import { Deferred, Effect, Exit, Fiber } from "effect";
import { TestClock, TestConsole } from "effect/testing";
import { afterEach, expect, vi } from "vitest";
import { z } from "zod";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { createStoragePackCatalogFx } from "~/pack-catalog/fx/createStoragePackCatalogFx";
import { readStorageGamePackFx } from "~/pack-catalog/fx/readStorageGamePackFx";
import { createFixtureFn, packFn } from "./readPackCatalogFx.test/fixture";

const recordSchema = z.object({
	message: z.object({
		operation: z.string(),
		elapsedMs: z.number(),
		outcome: z.string(),
	}),
});

afterEach(() => {
	vi.restoreAllMocks();
});

it.effect(
	"measures each native S3 listing page independently from object reads and admission",
	() =>
		Effect.gen(function* () {
			const fixture = yield* Effect.acquireRelease(Effect.promise(createFixtureFn), (value) =>
				Effect.promise(value.closeFn),
			);
			fixture.files.set(
				"catalog.json",
				JSON.stringify({
					serakki: SerakkiAppVersion,
					channel: "public",
				}),
			);
			fixture.files.set("actual/pack.json", JSON.stringify(packFn("actual")));
			fixture.files.set("catalog/cover.avif", "cover");
			const catalog = yield* createStoragePackCatalogFx([
				{
					url: "https://public.example.test",
					endpoint: fixture.endpoint,
					region: "de",
					bucket: "bucket",
					key: "fixture-readonly-password",
				},
			]);
			expect((yield* catalog.readFx("https://public.example.test")).games).toHaveLength(1);
			const serialized = (yield* TestConsole.logLines).map(String);
			const records = serialized.map((line) => recordSchema.parse(JSON.parse(line)).message);
			expect(records.map(({ operation }) => operation)).toEqual([
				"bunny.s3.catalog",
				"bunny.s3.list",
				"bunny.s3.list",
				"bunny.s3.pack",
				"bunny.pack-validate",
			]);
			expect(records.every(({ elapsedMs }) => elapsedMs === 0)).toBe(true);
			expect(
				fixture.requests.filter((request) => request.includes("list-type=2")),
			).toHaveLength(2);
			expect(serialized.join("\n")).not.toMatch(/fixture-|actual|bucket|example\.test/);
		}).pipe(Effect.scoped),
);

it.effect("retains a streamed body failure and never reports it as local validation", () =>
	Effect.gen(function* () {
		const failure = new Error("fixture-private-body-failure");
		const started = yield* Deferred.make<void>();
		let bodyController: ReadableStreamDefaultController<Uint8Array> | undefined;
		const stream = new ReadableStream<Uint8Array>(
			{
				start(value) {
					bodyController = value;
				},
				pull: () =>
					Effect.runPromise(Deferred.succeed(started, undefined).pipe(Effect.asVoid)),
			},
			{
				highWaterMark: 0,
			},
		);
		const s3 = new S3Client({
			region: "de",
			credentials: {
				accessKeyId: "fixture-key",
				secretAccessKey: "fixture-secret",
			},
			maxAttempts: 1,
			requestHandler: {
				handle: async () => ({
					response: {
						statusCode: 200,
						headers: {},
						body: stream,
					},
				}),
			},
		});
		const pending = yield* readStorageGamePackFx({
			url: "https://public.example.test",
			s3,
			bucket: "bucket",
			prefix: "actual/",
		}).pipe(Effect.result, Effect.forkChild);
		yield* Deferred.await(started);
		bodyController?.error(failure);
		expect(yield* Fiber.join(pending)).toMatchObject({
			_tag: "Failure",
			failure: {
				cause: failure,
			},
		});
		expect(yield* TestConsole.logLines).toHaveLength(1);
		const serialized = String((yield* TestConsole.logLines)[0]);
		expect(recordSchema.parse(JSON.parse(serialized)).message).toMatchObject({
			operation: "bunny.s3.pack",
			outcome: "failure",
		});
		expect(serialized).not.toContain(failure.message);
	}),
);

it.effect(
	"includes the streamed object body in external timing before local manifest validation",
	() =>
		Effect.gen(function* () {
			const started = yield* Deferred.make<void>();
			let bodyController: ReadableStreamDefaultController<Uint8Array> | undefined;
			const stream = new ReadableStream<Uint8Array>(
				{
					start(value) {
						bodyController = value;
					},
					pull: () =>
						Effect.runPromise(Deferred.succeed(started, undefined).pipe(Effect.asVoid)),
				},
				{
					highWaterMark: 0,
				},
			);
			const s3 = new S3Client({
				region: "de",
				credentials: {
					accessKeyId: "fixture-key",
					secretAccessKey: "fixture-secret",
				},
				maxAttempts: 1,
				requestHandler: {
					handle: async () => ({
						response: {
							statusCode: 200,
							headers: {},
							body: stream,
						},
					}),
				},
			});
			const pending = yield* readStorageGamePackFx({
				url: "https://public.example.test",
				s3,
				bucket: "bucket",
				prefix: "actual/",
			}).pipe(Effect.forkChild);
			yield* Deferred.await(started);
			expect(yield* TestConsole.logLines).toHaveLength(0);
			yield* TestClock.adjust(37);
			bodyController?.enqueue(new TextEncoder().encode(JSON.stringify(packFn("actual"))));
			bodyController?.close();
			expect((yield* Fiber.join(pending))?.pack.projectId).toBe("actual");
			const records = (yield* TestConsole.logLines).map(
				(line) => recordSchema.parse(JSON.parse(String(line))).message,
			);
			expect(records).toEqual([
				{
					operation: "bunny.s3.pack",
					elapsedMs: 37,
					outcome: "success",
				},
				{
					operation: "bunny.pack-validate",
					elapsedMs: 0,
					outcome: "success",
				},
			]);
		}),
);

it.effect(
	"cancels a pending object body and does not begin local validation after interruption",
	() =>
		Effect.gen(function* () {
			const started = yield* Deferred.make<void>();
			const cancelFn = vi.fn();
			const stream = new ReadableStream<Uint8Array>(
				{
					pull: () =>
						Effect.runPromise(Deferred.succeed(started, undefined).pipe(Effect.asVoid)),
					cancel: cancelFn,
				},
				{
					highWaterMark: 0,
				},
			);
			const s3 = new S3Client({
				region: "de",
				credentials: {
					accessKeyId: "fixture-key",
					secretAccessKey: "fixture-secret",
				},
				maxAttempts: 1,
				requestHandler: {
					handle: async () => ({
						response: {
							statusCode: 200,
							headers: {},
							body: stream,
						},
					}),
				},
			});
			const pending = yield* readStorageGamePackFx({
				url: "https://public.example.test",
				s3,
				bucket: "bucket",
				prefix: "actual/",
			}).pipe(Effect.forkChild);
			yield* Deferred.await(started);
			yield* TestClock.adjust(19);
			yield* Fiber.interrupt(pending);
			expect(Exit.hasInterrupts(yield* Fiber.await(pending))).toBe(true);
			expect(cancelFn).toHaveBeenCalledOnce();
			expect(yield* TestConsole.logLines).toHaveLength(1);
			expect(
				recordSchema.parse(JSON.parse(String((yield* TestConsole.logLines)[0]))).message,
			).toEqual({
				operation: "bunny.s3.pack",
				elapsedMs: 19,
				outcome: "interrupted",
			});
		}),
);
