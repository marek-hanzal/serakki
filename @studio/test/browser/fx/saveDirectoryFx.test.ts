// long-file: 253 lines; saveDirectoryFx stream-save scenarios (hashing, content-hash check, transfer and writer failures, held-phase interruption, cleanup Cause) on one inline fixture whose fetch and manifest stubs check lease and close ordering in place.
import { Cause, Effect, Exit } from "effect";
import { createHash } from "node:crypto";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { saveDirectoryFx } from "~studio/browser/fx/saveDirectoryFx";
import { createDirectoryHarnessFn } from "./saveDirectoryFx.test/createDirectoryHarnessFn";

const createFixtureFn = (hash?: string) => {
	const fs = createDirectoryHarnessFn();
	const state = Object.assign(fs.state, {
		bytes: Uint8Array.of(11, 12),
		signFx: Effect.void,
		prepareFx: Effect.void,
		leased: false,
	});
	const signal = new AbortController();
	const progress: saveDirectoryFx.Progress[] = [];
	const manifestFn = vi.fn((files: readonly saveDirectoryFx.SavedFile[]) => {
		expect(fs.events.at(-1)).toBe("close media/body.avif");
		return new TextEncoder().encode(JSON.stringify(files));
	});
	const fetchFn = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
		expect(state.leased).toBe(true);
		return new Response(
			new ReadableStream<Uint8Array>({
				start(stream) {
					stream.enqueue(state.bytes.slice(0, 1));
					stream.enqueue(state.bytes.slice(1));
					stream.close();
				},
				cancel() {
					fs.events.push("cancel response");
				},
			}),
		);
	});
	onTestFinished(() => {
		fetchFn.mockRestore();
	});
	const runFx = saveDirectoryFx({
		directory: fs.directory,
		prefix: "writer-test",
		signal: signal.signal,
		prepareFx: Effect.andThen(
			Effect.suspend(() => state.prepareFx),
			Effect.succeed({
				assertCurrentFx: Effect.void,
				files: [
					{
						path: "media/body.avif",
						size: 2,
						hash,
						url: {
							key: "body",
							useFx: <A, E, R>(consumeFx: (url: string) => Effect.Effect<A, E, R>) =>
								Effect.acquireUseRelease(
									Effect.sync(() => {
										state.leased = true;
									}),
									() =>
										Effect.andThen(
											Effect.suspend(() => state.signFx),
											() =>
												consumeFx(
													"https://private.invalid/body?token=signed-token",
												),
										),
									() =>
										Effect.sync(() => {
											state.leased = false;
										}),
								),
						},
					},
				],
				manifest: {
					path: "pack.json",
					contentFn: manifestFn,
				},
			}),
		),
		onProgressFn: (value) => {
			progress.push(value);
		},
	});
	return {
		...fs,
		state,
		signal,
		progress,
		manifestFn,
		fetchFn,
		runFx,
	};
};

describe("browser directory stream save", () => {
	it("hashes each media stream once and supplies actual bytes to the last manifest under its live URL lease", async () => {
		const f = createFixtureFn();
		const expectedHash = createHash("sha256").update(f.state.bytes).digest("hex");
		f.state.onWriteFn = (file) => expect(f.state.leased).toBe(file === "media/body.avif");
		f.state.onCloseFn = (file) => expect(f.state.leased).toBe(file === "media/body.avif");
		await Effect.runPromise(f.runFx);
		expect(f.files.get("media/body.avif")).toEqual(f.state.bytes);
		expect(f.manifestFn).toHaveBeenCalledExactlyOnceWith([
			{
				path: "media/body.avif",
				hash: expectedHash,
			},
		]);
		expect(f.fetchFn).toHaveBeenCalledExactlyOnceWith(
			"https://private.invalid/body?token=signed-token",
			expect.objectContaining({
				cache: "no-store",
			}),
		);
		expect(f.events).toEqual([
			"close media/body.avif",
			"close pack.json",
		]);
		expect(f.progress.at(-1)).toEqual({
			completed: 2,
			total: 2,
			file: "pack.json",
		});
		expect(f.state.leased).toBe(false);
		expect(f.removals).not.toHaveBeenCalled();
	});

	it.each([
		"matching",
		"changed",
	] as const)(
		"checks a %s native content hash before closing media or committing a manifest",
		async (content) => {
			const expected = createHash("sha256").update(Uint8Array.of(11, 12)).digest("hex");
			const f = createFixtureFn(expected);
			if (content === "matching") {
				await Effect.runPromise(f.runFx);
				expect(f.files.has("pack.json")).toBe(true);
				return;
			}
			f.state.bytes = Uint8Array.of(13, 14);
			await expect(Effect.runPromise(f.runFx)).rejects.toThrow("changed content");
			expect(f.events).toContain("abort media/body.avif");
			expect(f.events).not.toContain("close media/body.avif");
			expect(f.manifestFn).not.toHaveBeenCalled();
			expect([
				...f.children.values(),
			]).toEqual([
				f.previous,
			]);
		},
	);

	it.each([
		"short",
		"cancel",
	] as const)("settles a %s transfer and removes only its owned directory", async (failure) => {
		const f = createFixtureFn();
		if (failure === "short") f.state.bytes = Uint8Array.of(11);
		else f.state.onWriteFn = () => f.signal.abort();
		await expect(Effect.runPromise(f.runFx)).rejects.toThrow();
		expect(f.events).toContain("abort media/body.avif");
		expect(f.files.has("pack.json")).toBe(false);
		expect(f.removals).toHaveBeenCalledExactlyOnceWith(
			expect.stringContaining("writer-test-"),
			{
				recursive: true,
			},
		);
		expect([
			...f.children.values(),
		]).toEqual([
			f.previous,
		]);
		expect(f.progress.some(({ completed, total }) => total > 0 && completed === total)).toBe(
			false,
		);
		expect(f.state.leased).toBe(false);
	});

	it("cancels the admitted response body when writer creation fails", async () => {
		const f = createFixtureFn();
		f.state.onCreateWritableFn = () => {
			throw new Error("Disk unavailable");
		};
		await expect(Effect.runPromise(f.runFx)).rejects.toThrow("Disk unavailable");
		expect(f.events).toEqual([
			"cancel response",
		]);
		expect([
			...f.children.values(),
		]).toEqual([
			f.previous,
		]);
		expect(f.state.leased).toBe(false);
	});

	it.each([
		"preparation",
		"signing",
	] as const)(
		"interrupts held %s and joins rollback without waiting for its owner",
		async (phase) => {
			const f = createFixtureFn();
			const started = Promise.withResolvers<void>();
			f.state[phase === "preparation" ? "prepareFx" : "signFx"] = Effect.promise(() => {
				started.resolve();
				return new Promise<void>(() => {});
			});
			const result = Effect.runPromise(f.runFx);
			await started.promise;
			f.signal.abort();
			await expect(result).rejects.toThrow();
			expect(f.fetchFn).not.toHaveBeenCalled();
			expect([
				...f.children.values(),
			]).toEqual([
				f.previous,
			]);
			expect(f.state.leased).toBe(false);
		},
	);

	it.each([
		"directory",
		"writable",
	] as const)("retains %s cleanup failure in a cancellation Cause", async (cleanup) => {
		const f = createFixtureFn();
		const failure = new Error(`${cleanup} cleanup failed`);
		if (cleanup === "directory")
			f.state.onRemoveFn = () => {
				throw failure;
			};
		else
			f.state.onAbortFn = () => {
				throw failure;
			};
		f.state.onWriteFn = () => f.signal.abort();
		const result = await Effect.runPromiseExit(f.runFx);
		if (!Exit.isFailure(result)) throw new Error("Expected failed cancellation");
		expect(Cause.hasInterruptsOnly(result.cause)).toBe(false);
		if (cleanup === "directory") expect(Cause.pretty(result.cause)).toContain(failure.message);
		else {
			const aggregate = Cause.squash(result.cause);
			if (!(aggregate instanceof AggregateError))
				throw new Error("Missing failed writable abort");
			expect(aggregate.errors).toContain(failure);
		}
		expect(f.state.leased).toBe(false);
	});
});
