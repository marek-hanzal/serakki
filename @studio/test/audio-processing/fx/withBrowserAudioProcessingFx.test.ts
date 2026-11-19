import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { AudioProcessing } from "~studio/audio-processing/service/AudioProcessing";
import { withBrowserAudioProcessingFx } from "~studio/audio-processing/fx/withBrowserAudioProcessingFx";

it("keeps an unused batch lazy and cleans interruption inside an accepted-write mask", async () => {
	const construct = vi.fn(() => {
		throw new Error("An idle audio worker must remain lazy.");
	});
	vi.stubGlobal("Worker", construct);
	const exit = await Effect.runPromise(
		withBrowserAudioProcessingFx(Effect.never).pipe(
			Effect.uninterruptible,
			Effect.timeout(20),
			Effect.exit,
		),
	);
	expect(exit._tag).toBe("Failure");
	expect(construct).not.toHaveBeenCalled();
});

it("retains early transport failure and releases the failed worker and its bootstrap URL", async () => {
	const events: string[] = [];
	vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:audio-processing-test");
	const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
	class FailedWorker extends EventTarget {
		constructor() {
			super();
			setTimeout(() => {
				this.dispatchEvent(
					Object.assign(new Event("error"), {
						error: new Error("Broken module"),
					}),
				);
			}, 0);
		}
		postMessage() {
			events.push("close protocol");
		}
		terminate() {
			events.push("terminated");
		}
	}
	vi.stubGlobal("Worker", FailedWorker);
	await expect(
		Effect.runPromise(
			withBrowserAudioProcessingFx(
				Effect.gen(function* () {
					const processing = yield* AudioProcessing;
					return yield* processing.processFx({
						channels: [
							new Float32Array(4),
						],
					});
				}),
			).pipe(Effect.timeout("2 seconds")),
		),
	).rejects.toMatchObject({
		_tag: "AudioProcessingError",
	});
	expect(events).toEqual([
		"close protocol",
		"terminated",
	]);
	expect(revoke).toHaveBeenCalledWith("blob:audio-processing-test");
});

it("terminates a pending worker before graceful RPC cleanup when the batch is interrupted", async () => {
	const events: string[] = [];
	vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:audio-processing-pending");
	vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
	class PendingWorker extends EventTarget {
		postMessage(message: unknown) {
			if (Array.isArray(message) && message[0] === 1) events.push("close protocol");
		}
		terminate() {
			events.push("terminated");
		}
	}
	vi.stubGlobal("Worker", PendingWorker);
	const exit = await Effect.runPromise(
		withBrowserAudioProcessingFx(
			Effect.gen(function* () {
				const processing = yield* AudioProcessing;
				return yield* processing.processFx({
					channels: [
						new Float32Array(4),
					],
				});
			}),
		).pipe(Effect.uninterruptible, Effect.timeout(30), Effect.exit),
	);
	expect(exit._tag).toBe("Failure");
	expect(events).toEqual([
		"terminated",
		"close protocol",
	]);
});
