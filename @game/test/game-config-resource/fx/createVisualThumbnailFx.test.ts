import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Cause, Effect, Exit, Fiber } from "effect";
import { expect, it, vi } from "vitest";
import { createVisualThumbnailFx } from "~/game-config-resource/fx/createVisualThumbnailFx";
import { ImageProcessing } from "~/image-processing/service/ImageProcessing";

const read = vi.hoisted(() => ({
	path: "",
	startedFn: (_signal: AbortSignal | undefined, _pending: Promise<Uint8Array>) => {},
}));
vi.mock("node:fs/promises", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs/promises")>();
	return {
		...fs,
		readFile: (
			path: Parameters<typeof fs.readFile>[0],
			options?: {
				signal?: AbortSignal;
			},
		) => {
			const pending = fs.readFile(path, options);
			if (path === read.path) read.startedFn(options?.signal, pending);
			return pending;
		},
	};
});

it("aborts the native thumbnail read when its caller leaves without starting the codec", async () => {
	const root = await mkdtemp(join(tmpdir(), "serakki-thumbnail-read-"));
	const source = join(root, "icon.avif");
	await writeFile(source, new Uint8Array(1024));
	const started = Promise.withResolvers<{
		signal: AbortSignal | undefined;
		pending: Promise<Uint8Array>;
	}>();
	read.path = source;
	read.startedFn = (signal, pending) =>
		started.resolve({
			signal,
			pending,
		});
	const processFx = vi.fn(() => Effect.die("Cancelled thumbnail must not enter its codec."));
	const fiber = Effect.runFork(
		createVisualThumbnailFx(source).pipe(
			Effect.provideService(ImageProcessing, {
				bakeMaterialFx: () => Effect.die("Unexpected Material bake"),
				processFx,
			}),
		),
	);
	try {
		const { signal, pending } = await started.promise;
		const nativeExit = pending.then(
			() => ({
				type: "success",
			}),
			(cause) => ({
				type: "failure",
				cause,
			}),
		);
		await Effect.runPromise(Fiber.interrupt(fiber));
		const exit = await Effect.runPromise(Fiber.await(fiber));
		if (Exit.isSuccess(exit)) throw new Error("Cancelled thumbnail was published.");
		expect(exit.cause.reasons.every(Cause.isInterruptReason)).toBe(true);
		expect(await nativeExit).toMatchObject({
			type: "failure",
			cause: {
				name: "AbortError",
				code: "ABORT_ERR",
			},
		});
		expect(signal?.aborted).toBe(true);
		expect(processFx).not.toHaveBeenCalled();
	} finally {
		await Effect.runPromise(Fiber.interrupt(fiber));
		read.path = "";
		await rm(root, {
			recursive: true,
			force: true,
		});
	}
});
