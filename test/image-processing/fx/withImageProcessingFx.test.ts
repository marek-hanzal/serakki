import { Worker } from "node:worker_threads";
import * as NodeWorker from "@effect/platform-node/NodeWorker";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { ImageProcessing } from "~/image-processing/service/ImageProcessing";
import { withImageProcessingFx } from "~/image-processing/fx/withImageProcessingFx";
import { withNodeImageProcessingFx } from "~/image-processing/fx/withNodeImageProcessingFx";

it("retains the caller's exact subview across repeated real-worker transfers", async () => {
	const owned = new Uint8Array([
		99,
		1,
		2,
		3,
		255,
		88,
	]);
	const bytes = owned.subarray(1, 5);
	const outputs = await Effect.runPromise(
		Effect.gen(function* () {
			const processing = yield* ImageProcessing;
			return yield* Effect.forEach(
				[
					0,
					1,
				],
				() =>
					processing.processFx({
						bytes,
						format: "rgba",
						inputWidth: 1,
						inputHeight: 1,
						output: "rgba",
					}),
				{
					concurrency: 1,
				},
			);
		}).pipe(withNodeImageProcessingFx),
	);
	for (const output of outputs) {
		expect(output.bytes).toEqual(
			new Uint8Array([
				1,
				2,
				3,
				255,
			]),
		);
		expect([
			output.width,
			output.height,
		]).toEqual([
			1,
			1,
		]);
	}
	expect(owned).toEqual(
		new Uint8Array([
			99,
			1,
			2,
			3,
			255,
			88,
		]),
	);
	expect(bytes.byteLength).toBe(4);
});

it("returns constructor failure and closes a successfully started sibling before settling", async () => {
	const workers: Worker[] = [];
	let exited = 0;
	let spawned = 0;
	const operation = Effect.gen(function* () {
		const processing = yield* ImageProcessing;
		return yield* processing.processFx({
			bytes: new Uint8Array([
				1,
				2,
				3,
				255,
			]),
			format: "rgba",
			inputWidth: 1,
			inputHeight: 1,
			output: "avif",
		});
	});
	await expect(
		Effect.runPromise(
			withImageProcessingFx(
				operation,
				NodeWorker.layer(() => {
					if (spawned++ === 1) throw new Error("Worker construction was rejected.");
					const worker = new Worker("setInterval(() => {}, 1000)", {
						eval: true,
					});
					workers.push(worker);
					worker.once("exit", () => {
						exited++;
					});
					return worker;
				}),
				Effect.promise(async () => {
					await Promise.all(workers.map((worker) => worker.terminate()));
				}),
			).pipe(Effect.timeout("2 seconds")),
		),
	).rejects.toMatchObject({
		_tag: "ImageProcessingError",
	});
	expect(spawned).toBe(2);
	expect(workers).toHaveLength(1);
	expect(exited).toBe(1);
});

it("interrupts the entire preparation batch inside an accepted-write interruption mask", async () => {
	let cleaned = false;
	let interrupted = 0;
	const operation = Effect.forEach(
		[
			0,
			1,
		],
		() =>
			Effect.never.pipe(
				Effect.onInterrupt(() =>
					Effect.sync(() => {
						interrupted++;
					}),
				),
			),
		{
			concurrency: 2,
		},
	);
	const exit = await Effect.runPromise(
		withImageProcessingFx(
			operation,
			NodeWorker.layer(() => {
				throw new Error("An idle codec pool must remain lazy.");
			}),
			Effect.sync(() => {
				cleaned = true;
			}),
		).pipe(Effect.uninterruptible, Effect.timeout(30), Effect.exit),
	);
	expect(exit._tag).toBe("Failure");
	expect(interrupted).toBe(2);
	expect(cleaned).toBe(true);
});
