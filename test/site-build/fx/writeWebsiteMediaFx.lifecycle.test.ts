import { setImmediate } from "node:timers/promises";
import { Cause, Effect, Exit, Fiber } from "effect";
import { expect, it, vi } from "vitest";
import { ImageProcessing } from "~/image-processing/service/ImageProcessing";
import { writeWebsiteMediaFx } from "~/site-build/fx/writeWebsiteMediaFx";
import { WebsiteImagesSchema } from "~/site-playground/schema/WebsiteImagesSchema";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";

const io = vi.hoisted(() => ({
	mkdir: vi.fn(),
	readFile: vi.fn(),
	writeFile: vi.fn(),
}));
vi.mock("node:fs/promises", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("node:fs/promises")>()),
	...io,
}));
const props = {
	config: {
		...testGameDirectoryConfig,
		resources: {
			...testGameDirectoryConfig.resources,
			icon: "icon",
		},
	},
	resources: [
		{
			uid: "artwork",
			type: "image",
			path: "/source/artwork.avif",
			title: "Test artwork",
		},
		{
			uid: "icon",
			type: "artwork",
			path: "/source/icon.avif",
			title: "Test icon",
		},
	],
	publicRoot: "/website-media",
	images: WebsiteImagesSchema.parse(
		Object.fromEntries(
			WebsiteImagesSchema.keyType.options.map((role) => [
				role,
				"artwork",
			]),
		),
	),
} satisfies writeWebsiteMediaFx.Props;

for (const { kind, index } of [
	{
		kind: "mkdir",
		index: 1,
	},
	{
		kind: "read",
		index: 2,
	},
	{
		kind: "read",
		index: 3,
	},
	{
		kind: "read",
		index: 4,
	},
	{
		kind: "write",
		index: 1,
	},
	{
		kind: "write",
		index: 3,
	},
	{
		kind: "write",
		index: 4,
	},
] as const) {
	it(`cancels media ${kind} ${index} without releasing accepted writes or admitting later processing`, async () => {
		const entered = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		const finished = Promise.withResolvers<void>();
		const counts = {
			mkdir: 0,
			read: 0,
			write: 0,
			process: 0,
		};
		const events: string[] = [];
		const nativeFailure = new Error("Accepted native media operation failed late.");
		const cleanupDefect = new Error("Processor cleanup defect.");
		let signal: AbortSignal | undefined;
		let closed = false;
		const operationFn = async (
			step: "mkdir" | "read" | "write",
			options?: {
				signal?: AbortSignal;
			},
		) => {
			counts[step]++;
			if (step !== kind || counts[step] !== index) return;
			signal = options?.signal;
			signal?.addEventListener("abort", () => events.push("read aborted"), {
				once: true,
			});
			entered.resolve();
			try {
				await release.promise;
				events.push("native settled");
				if (kind !== "read") throw nativeFailure;
				if (signal?.aborted) throw new DOMException("Read aborted.", "AbortError");
			} finally {
				finished.resolve();
			}
		};
		io.mkdir.mockImplementation(() => operationFn("mkdir"));
		io.readFile.mockImplementation(
			async (
				_path,
				options?: {
					signal?: AbortSignal;
				},
			) => {
				await operationFn("read", options);
				return Buffer.of(7);
			},
		);
		io.writeFile.mockImplementation(() => operationFn("write"));
		// The injected processor's enclosing owner models the same release ordering as the native pool.
		const fiber = Effect.runFork(
			Effect.acquireUseRelease(
				Effect.void,
				() =>
					writeWebsiteMediaFx(props).pipe(
						Effect.provideService(ImageProcessing, {
							processFx: () =>
								Effect.sync(() => {
									counts.process++;
									return {
										bytes: Uint8Array.of(7),
										width: 1,
										height: 1,
									};
								}),
						}),
					),
				() =>
					Effect.sync(() => {
						closed = true;
						events.push("processor closed");
					}).pipe(
						Effect.andThen(
							kind === "write" && index === 4
								? Effect.die(cleanupDefect)
								: Effect.void,
						),
					),
			),
		);
		try {
			await entered.promise;
			const before = {
				...counts,
			};
			const cancellation = Effect.runPromise(Fiber.interruptAs(fiber, 887));
			await setImmediate();
			if (kind === "read") {
				expect(signal?.aborted).toBe(true);
				expect(closed).toBe(true);
				expect(events).toEqual([
					"read aborted",
					"processor closed",
				]);
			} else {
				expect(fiber.pollUnsafe()).toBeUndefined();
				expect(closed).toBe(false);
				expect(events).toEqual([]);
			}
			release.resolve();
			await cancellation;
			const exit = await Effect.runPromise(Fiber.await(fiber));
			if (!Exit.isFailure(exit)) throw new Error("Interrupted media preparation succeeded.");
			expect(
				exit.cause.reasons.some(
					(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 887,
				),
			).toBe(true);
			if (kind === "read") expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
			else {
				const failures = exit.cause.reasons.filter(Cause.isFailReason);
				expect(failures).toHaveLength(1);
				expect(failures[0]?.error).toBe(nativeFailure);
				expect(events).toEqual([
					"native settled",
					"processor closed",
				]);
			}
			if (kind === "write" && index === 4) {
				const defects = exit.cause.reasons.filter(Cause.isDieReason);
				expect(defects).toHaveLength(1);
				expect(defects[0]?.defect).toBe(cleanupDefect);
			}
			expect(counts).toEqual(before);
			expect(closed).toBe(true);
		} finally {
			release.resolve();
			await Effect.runPromise(Fiber.interrupt(fiber));
			await finished.promise;
			await setImmediate();
		}
	});
}
