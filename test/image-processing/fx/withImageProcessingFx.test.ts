import { Worker } from "node:worker_threads";
import * as NodeWorker from "@effect/platform-node/NodeWorker";
import { Cause, Effect, Exit, Layer } from "effect";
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

it.each([
	false,
	true,
])(
	"retains constructor failure and closes its sibling even if cleanup fails (%s)",
	async (cleanupFails) => {
		const workers: Worker[] = [];
		let exited = 0;
		let spawned = 0;
		let platformClosed = false;
		const cleanupError = new Error("Worker termination acknowledgement failed.");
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
		const exit = await Effect.runPromiseExit(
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
				}).pipe(
					Layer.provideMerge(
						Layer.effectDiscard(
							Effect.addFinalizer(() =>
								Effect.sync(() => {
									platformClosed = true;
								}),
							),
						),
					),
				),
				Effect.promise(async () => {
					await Promise.all(workers.map((worker) => worker.terminate()));
					if (cleanupFails) throw cleanupError;
				}),
			).pipe(Effect.timeout("2 seconds")),
		);
		if (Exit.isSuccess(exit)) throw new Error("Worker construction failure was hidden.");
		if (cleanupFails) {
			const reason = exit.cause.reasons[0];
			if (!Cause.isDieReason(reason) || !Cause.isCause(reason.defect))
				throw new Error("Worker cleanup Cause was not kept fatal.");
			expect(Cause.hasFails(reason.defect)).toBe(true);
			expect(reason.defect.reasons.find(Cause.isDieReason)?.defect).toBe(cleanupError);
		} else {
			expect(exit.cause.reasons.find(Cause.isFailReason)?.error).toMatchObject({
				_tag: "ImageProcessingError",
			});
		}
		expect(spawned).toBe(2);
		expect(workers).toHaveLength(1);
		expect(exited).toBe(1);
		expect(platformClosed).toBe(true);
	},
);
