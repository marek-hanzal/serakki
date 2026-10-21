import { Cause, Deferred, Effect, Exit, Fiber, Result } from "effect";
import { TestClock } from "effect/testing";
import { it } from "@effect/vitest";
import { expect, vi } from "vitest";
import { createFixtureFn } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.test/fixture";
import { createGameGrantFixtureFx } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.grants.test/fixture";
import { createRemoteFileSystemFx } from "~/remote-filesystem/fx/createRemoteFileSystemFx";
import { RemoteFileAccessSchema } from "~/remote-filesystem/schema/RemoteFileAccessSchema";

it("fails the whole batch when an expired signing response requires unavailable renewal", async () => {
	const dataFetchFn = vi.fn<typeof fetch>();
	const { fileSystem, signingFetchFn } = await createFixtureFn(dataFetchFn);
	const signFn = signingFetchFn.getMockImplementation();
	if (signFn === undefined) throw new Error("Missing signing fixture.");
	const unavailable = new Response(null, {
		status: 503,
	});
	signingFetchFn.mockImplementationOnce(async (...args) => {
		const response = await signFn(...args);
		const grants = RemoteFileAccessSchema.array().parse(await response.json());
		return Response.json(
			grants.map((grant) => ({
				...grant,
				expiresAt: 0,
			})),
		);
	});
	signingFetchFn.mockResolvedValue(unavailable);
	const result = await Effect.runPromise(
		fileSystem
			.readFilesFx([
				"studio/projects/a/project.json",
				"studio/projects/b/project.json",
			])
			.pipe(Effect.result),
	);
	expect(Result.isFailure(result)).toBe(true);
	if (Result.isFailure(result)) expect(result.failure).toHaveProperty("cause", unavailable);
	expect(signingFetchFn.mock.calls.length).toBeGreaterThan(1);
	expect(dataFetchFn).not.toHaveBeenCalled();
});

it("keeps initial signing failure global and actual S3 response/body failures local", async () => {
	const unavailable = new Response(null, {
		status: 503,
	});
	const bodyFailure = new Error("Body interrupted by storage");
	const dataFetchFn = vi.fn<typeof fetch>(async (input) => {
		const path = new URL(String(input)).pathname;
		if (path.endsWith("/unavailable.json")) return unavailable;
		if (path.endsWith("/body.json"))
			return new Response(
				new ReadableStream({
					start(controller) {
						controller.error(bodyFailure);
					},
				}),
			);
		if (path.endsWith("/missing.json"))
			return new Response(null, {
				status: 404,
			});
		return new Response(Uint8Array.of(7));
	});
	const { fileSystem, signingFetchFn } = await createFixtureFn(dataFetchFn);
	signingFetchFn.mockResolvedValueOnce(unavailable);
	expect(
		Result.isFailure(
			await Effect.runPromise(
				fileSystem
					.readFilesFx([
						"healthy.json",
					])
					.pipe(Effect.result),
			),
		),
	).toBe(true);
	expect(dataFetchFn).not.toHaveBeenCalled();
	const results = await Effect.runPromise(
		fileSystem.readFilesFx([
			"unavailable.json",
			"body.json",
			"missing.json",
			"healthy.json",
		]),
	);
	expect(results.get("unavailable.json")).toEqual(Result.fail(unavailable));
	expect(results.get("body.json")).toEqual(Result.fail(bodyFailure));
	expect(results.get("missing.json")).toEqual(Result.succeed(null));
	expect(results.get("healthy.json")).toEqual(Result.succeed(Uint8Array.of(7)));
});

for (const renewalFails of [
	true,
	false,
])
	it.effect(`preserves late-read expiry renewal with signing failure=${renewalFails}`, () =>
		Effect.gen(function* () {
			const fixture = yield* createGameGrantFixtureFx();
			const path = "studio/projects/a/project.json";
			const started = yield* Deferred.make<void>();
			const response = yield* Deferred.make<Response>();
			fixture.dataFetchFn.mockImplementationOnce(() =>
				Effect.runPromise(
					Deferred.succeed(started, undefined).pipe(
						Effect.andThen(Deferred.await(response)),
					),
				),
			);
			fixture.objects.set(path, {
				bytes: Uint8Array.of(7),
				modifiedAtMs: 0,
			});
			const reading = yield* fixture.files
				.readFilesFx([
					path,
				])
				.pipe(Effect.forkChild);
			yield* Deferred.await(started);
			yield* TestClock.adjust(3_600_001);
			const unavailable = new Response(null, {
				status: 503,
			});
			if (renewalFails) fixture.signingFetchFn.mockResolvedValue(unavailable);
			yield* Deferred.succeed(
				response,
				new Response(null, {
					status: 403,
				}),
			);
			const result = yield* Fiber.join(reading).pipe(Effect.result);
			if (renewalFails) {
				expect(Result.isFailure(result)).toBe(true);
				if (Result.isFailure(result))
					expect(result.failure).toHaveProperty("cause", unavailable);
			} else {
				expect(result).toEqual(
					Result.succeed(
						new Map([
							[
								path,
								Result.succeed(Uint8Array.of(7)),
							],
						]),
					),
				);
			}
			expect(fixture.signingFetchFn).toHaveBeenCalledTimes(2);
			expect(fixture.dataFetchFn).toHaveBeenCalledTimes(renewalFails ? 1 : 2);
		}),
	);

it("signs 65 files in two metadata requests per operation and bounds direct S3 concurrency", async () => {
	const objects = new Map<string, Uint8Array>();
	let active = 0;
	let maximumActive = 0;
	const dataFetchFn = vi.fn<typeof fetch>(async (input, init) => {
		active += 1;
		maximumActive = Math.max(maximumActive, active);
		await new Promise<void>((resolve) => queueMicrotask(resolve));
		try {
			const path = new URL(String(input)).pathname;
			expect(path).toMatch(/^\/user-files\/alice\/studio\/projects\/a\/items\//);
			expect(init?.credentials).toBe("omit");
			if (init?.method === "PUT") {
				objects.set(path, new Uint8Array(await new Response(init.body).arrayBuffer()));
				return new Response(null);
			}
			if (init?.method === "DELETE") {
				objects.delete(path);
				return new Response(null, {
					status: 204,
				});
			}
			const bytes = objects.get(path);
			return new Response(bytes === undefined ? null : Uint8Array.from(bytes));
		} finally {
			active -= 1;
		}
	});
	const { fileSystem, signingFetchFn } = await createFixtureFn(dataFetchFn);
	const files = Array.from(
		{
			length: 65,
		},
		(_, index) => ({
			path: `studio/projects/a/items/item-${index}.json`,
			bytes: new Uint8Array([
				index,
			]),
			contentType: "application/json",
		}),
	);
	await Effect.runPromise(fileSystem.writeFilesFx(files));
	expect(signingFetchFn).toHaveBeenCalledTimes(2);
	expect(objects.size).toBe(65);
	const paths = files.map((file) => file.path);
	const read = await Effect.runPromise(fileSystem.readFilesFx(paths));
	expect(signingFetchFn).toHaveBeenCalledTimes(4);
	for (const file of files) expect(read.get(file.path)).toEqual(Result.succeed(file.bytes));
	await Effect.runPromise(fileSystem.removeFilesFx(paths));
	expect(signingFetchFn).toHaveBeenCalledTimes(6);
	expect(objects.size).toBe(0);
	expect(dataFetchFn).toHaveBeenCalledTimes(195);
	expect(maximumActive).toBe(8);
	const metadata = signingFetchFn.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
	expect(metadata.map((chunk) => (Array.isArray(chunk) ? chunk.length : 1))).toEqual([
		64,
		1,
		64,
		1,
		64,
		1,
	]);
	expect(JSON.stringify(metadata)).not.toContain('"bytes"');
});

it("rejects a partial batch grant before sending any file to an unpaired URL", async () => {
	const dataFetchFn = vi.fn<typeof fetch>();
	const { fileSystem, signingFetchFn } = await createFixtureFn(dataFetchFn);
	signingFetchFn.mockResolvedValue(
		Response.json([
			{
				url: "https://storage.example.test/alice/a",
				method: "GET",
				prefix: "alice/",
				expiresAt: Math.floor(Date.now() / 1000) + 300,
			},
		]),
	);
	expect(
		(
			await Effect.runPromise(
				Effect.result(
					fileSystem.readFilesFx([
						"a.json",
						"b.json",
					]),
				),
			)
		)._tag,
	).toBe("Failure");
	expect(dataFetchFn).not.toHaveBeenCalled();
});

it("preflights each read key without poisoning healthy batch reads or exceeding the full account key", async () => {
	const dataFetchFn = vi.fn<typeof fetch>(async () => new Response(Uint8Array.of(7)));
	const { fileSystem, signingFetchFn } = await createFixtureFn(dataFetchFn);
	const exact = "a".repeat(1018),
		oversized = "a".repeat(1019);
	const reads = await Effect.runPromise(
		fileSystem.readFilesFx([
			exact,
			oversized,
			"../bob/project.json",
			"valid.json",
		]),
	);
	expect(reads.get(exact)).toEqual(Result.succeed(Uint8Array.of(7)));
	expect(reads.get("valid.json")).toEqual(Result.succeed(Uint8Array.of(7)));
	expect(reads.get(oversized)?._tag).toBe("Failure");
	expect(reads.get("../bob/project.json")?._tag).toBe("Failure");
	expect(JSON.parse(String(signingFetchFn.mock.calls[0]?.[1]?.body))).toEqual([
		{
			action: "read",
			path: exact,
		},
		{
			action: "read",
			path: "valid.json",
		},
	]);
	expect(dataFetchFn).toHaveBeenCalledTimes(2);
});

it("rejects document retirement after signing instead of publishing per-file admission failures", async () => {
	const dataFetchFn = vi.fn<typeof fetch>();
	const { signingFetchFn } = await createFixtureFn(dataFetchFn);
	let retired = false;
	const originalFn = signingFetchFn.getMockImplementation();
	if (originalFn === undefined) throw new Error("Missing signing fixture.");
	signingFetchFn.mockImplementationOnce(async (...args) => {
		const result = await originalFn(...args);
		retired = true;
		return result;
	});
	const files = await Effect.runPromise(
		createRemoteFileSystemFx(
			{
				baseUrl: "https://app.example.test/api",
				clientId: "document",
				fetchFn: signingFetchFn,
				readyFx: Effect.suspend(() =>
					retired ? Effect.fail(new Error("Retired document")) : Effect.void,
				),
				subscribeSessionReplacedFn: () => () => {},
			},
			dataFetchFn,
			"alice",
		),
	);
	expect(
		(
			await Effect.runPromise(
				files
					.readFilesFx([
						"a.json",
						"b.json",
					])
					.pipe(Effect.result),
			)
		)._tag,
	).toBe("Failure");
	expect(dataFetchFn).not.toHaveBeenCalled();
	expect(signingFetchFn).toHaveBeenCalledOnce();
});

it("interrupts the whole read batch and aborts every pending response body", async () => {
	const signals: (AbortSignal | null | undefined)[] = [];
	const dataFetchFn = vi.fn<typeof fetch>(async (_input, init) => {
		signals.push(init?.signal);
		return new Response(
			new ReadableStream({
				start(controller) {
					init?.signal?.addEventListener(
						"abort",
						() => controller.error(new Error("Interrupted")),
						{
							once: true,
						},
					);
				},
			}),
		);
	});
	const { fileSystem } = await createFixtureFn(dataFetchFn);
	const controller = new AbortController();
	const pending = Effect.runPromiseExit(
		fileSystem.readFilesFx([
			"a.json",
			"b.json",
		]),
		{
			signal: controller.signal,
		},
	);
	await vi.waitFor(() => expect(dataFetchFn).toHaveBeenCalledTimes(2));
	controller.abort();
	const exit = await pending;
	expect(Exit.isFailure(exit) && Cause.hasInterrupts(exit.cause)).toBe(true);
	expect(signals.every((signal) => signal?.aborted)).toBe(true);
});
