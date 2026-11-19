import { access, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { Effect, Fiber } from "effect";
import { expect, it, vi } from "vitest";
import { prepareVisualResourceFileFx } from "~studio/game-config-resource/fx/prepareVisualResourceFileFx";
import { ImageProcessing } from "~studio/image-processing/service/ImageProcessing";

const read = vi.hoisted(() => ({
	path: "",
	startedFn: () => {},
	wait: Promise.resolve(),
}));
vi.mock("node:fs/promises", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs/promises")>();
	return {
		...fs,
		readFile: async (path: Parameters<typeof fs.readFile>[0]) => {
			if (path !== read.path) return fs.readFile(path);
			const handle = await fs.open(path, "r");
			try {
				read.startedFn();
				await read.wait;
				return await handle.readFile();
			} finally {
				await handle.close();
			}
		},
	};
});

it("joins an open upload read before cancellation removes its source and never starts the codec", async () => {
	const root = await mkdtemp(join(tmpdir(), "serakki-import-read-"));
	const source = join(root, "upload.png");
	await writeFile(
		source,
		new Uint8Array([
			1,
			2,
			3,
		]),
	);
	let releaseFn = () => {};
	const started = new Promise<void>((resolve) => {
		read.startedFn = resolve;
	});
	read.path = source;
	read.wait = new Promise<void>((resolve) => {
		releaseFn = resolve;
	});
	let cleaned = false;
	let settled = false;
	const processFx = vi.fn(() => Effect.die("Cancelled preparation must not enter its codec."));
	const task = Effect.acquireUseRelease(
		Effect.succeed(root),
		() =>
			prepareVisualResourceFileFx({
				source,
				target: join(root, "result.avif"),
				uid: 401,
				type: "image",
			}),
		() =>
			Effect.promise(async () => {
				await rm(root, {
					recursive: true,
				});
				cleaned = true;
			}),
	).pipe(
		Effect.provideService(ImageProcessing, {
			bakeMaterialFx: () => Effect.die("Unexpected Material bake"),
			processFx,
		}),
	);
	const fiber = Effect.runFork(task);
	try {
		await started;
		const cancellation = Effect.runPromise(Fiber.interrupt(fiber)).then(() => {
			settled = true;
		});
		await setImmediate();
		expect(cleaned).toBe(false);
		expect(settled).toBe(false);
		releaseFn();
		await cancellation;
		expect(cleaned).toBe(true);
		expect(processFx).not.toHaveBeenCalled();
		await expect(access(root)).rejects.toThrow();
	} finally {
		releaseFn();
		await Effect.runPromise(Fiber.interrupt(fiber));
		read.path = "";
		await rm(root, {
			recursive: true,
			force: true,
		});
	}
});
