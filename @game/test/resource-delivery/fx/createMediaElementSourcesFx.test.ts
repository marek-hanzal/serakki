// @vitest-environment jsdom
import { Deferred, Effect } from "effect";
import { expect, it } from "@effect/vitest";
import { vi } from "vitest";
import { createMediaElementSourcesFx } from "~/resource-delivery/fx/createMediaElementSourcesFx";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

it.effect(
	"renews an expired native stream and honors pause and seek commands made during renewal",
	() =>
		Effect.gen(function* () {
			let requests = 0;
			const renewalStarted = yield* Deferred.make<void>(),
				renewalReleased = yield* Deferred.make<void>();
			const url: MediaUrl = {
				key: "theme",
				useFx: (consumeFx) =>
					Effect.gen(function* () {
						requests += 1;
						if (requests === 2) {
							yield* Deferred.succeed(renewalStarted, undefined);
							yield* Deferred.await(renewalReleased);
						}
						return yield* consumeFx(`https://cdn.test/${requests}.ogg`);
					}).pipe(
						Effect.retry({
							times: 2,
						}),
					),
			};
			const element = document.createElement("audio");
			const play = vi.spyOn(element, "play").mockResolvedValue();
			vi.spyOn(element, "pause").mockImplementation(() => {});
			const rebound = yield* Deferred.make<void>(),
				reboundAgain = yield* Deferred.make<void>();
			const load = vi.spyOn(element, "load").mockImplementation(() => {
				element.currentTime = 0;
				if (load.mock.calls.length === 2)
					Effect.runSync(Deferred.succeed(rebound, undefined));
				if (load.mock.calls.length === 3)
					Effect.runSync(Deferred.succeed(reboundAgain, undefined));
			});
			const failed = vi.fn();
			const sources = yield* createMediaElementSourcesFx();
			yield* Effect.promise(() => sources.loadFn(element, url, failed));
			yield* Effect.promise(() => sources.playFn(element));
			element.currentTime = 77;
			element.dispatchEvent(new Event("error"));
			yield* Deferred.await(renewalStarted);
			sources.pauseFn(element);
			sources.seekFn(element, 101);
			yield* Deferred.succeed(renewalReleased, undefined);
			yield* Deferred.await(rebound);
			element.dispatchEvent(new Event("loadedmetadata"));
			expect(element.currentTime).toBe(101);
			expect(element.src).toBe("https://cdn.test/2.ogg");
			expect(play).toHaveBeenCalledTimes(1);
			expect(failed).not.toHaveBeenCalled();
			yield* Effect.promise(() => sources.playFn(element));
			element.currentTime = 92;
			element.dispatchEvent(new Event("error"));
			yield* Deferred.await(reboundAgain);
			element.dispatchEvent(new Event("loadedmetadata"));
			expect(element.currentTime).toBe(92);
			expect(play).toHaveBeenCalledTimes(3);
			expect(requests).toBe(3);
			yield* sources.closeFx;
		}),
);

it.effect(
	"replacement cancels expired audio acquisition before it can overwrite or fail the successor",
	() =>
		Effect.gen(function* () {
			const started = yield* Deferred.make<void>(),
				release = yield* Deferred.make<void>();
			let requests = 0;
			const url: MediaUrl = {
				key: "old",
				useFx: (consumeFx) =>
					Effect.gen(function* () {
						requests += 1;
						if (requests === 2) {
							yield* Deferred.succeed(started, undefined);
							yield* Deferred.await(release);
						}
						return yield* consumeFx("https://cdn.test/old.ogg");
					}).pipe(
						Effect.retry({
							times: 2,
						}),
					),
			};
			const element = document.createElement("audio");
			vi.spyOn(element, "load").mockImplementation(() => {});
			const failed = vi.fn(),
				sources = yield* createMediaElementSourcesFx();
			yield* Effect.promise(() => sources.loadFn(element, url, failed));
			element.dispatchEvent(new Event("error"));
			yield* Deferred.await(started);
			yield* Effect.promise(() =>
				sources.loadFn(element, "https://cdn.test/new.ogg", failed),
			);
			yield* Deferred.succeed(release, undefined);
			yield* Effect.yieldNow;
			expect(element.src).toBe("https://cdn.test/new.ogg");
			expect(failed).not.toHaveBeenCalled();
			yield* sources.closeFx;
		}),
);

it.effect(
	"late native play rejection cannot settle a successor attempt or override a later pause",
	() =>
		Effect.gen(function* () {
			let requests = 0;
			const url: MediaUrl = {
				key: "theme",
				useFx: (consumeFx) =>
					Effect.gen(function* () {
						requests += 1;
						return yield* consumeFx(`https://cdn.test/${requests}.ogg`);
					}).pipe(
						Effect.retry({
							times: 2,
						}),
					),
			};
			const element = document.createElement("audio");
			const rebound = yield* Deferred.make<void>(),
				reboundAgain = yield* Deferred.make<void>();
			const load = vi.spyOn(element, "load").mockImplementation(() => {
				element.currentTime = 0;
				if (load.mock.calls.length === 2)
					Effect.runSync(Deferred.succeed(rebound, undefined));
				if (load.mock.calls.length === 3)
					Effect.runSync(Deferred.succeed(reboundAgain, undefined));
			});
			let rejectOldFn: (error: Error) => void = () => {
				throw new Error("Missing old play.");
			};
			let rejectCurrentFn: (error: Error) => void = () => {
				throw new Error("Missing current play.");
			};
			vi.spyOn(element, "play")
				.mockResolvedValueOnce()
				.mockImplementationOnce(
					() =>
						new Promise((_resolve, reject) => {
							rejectOldFn = reject;
						}),
				)
				.mockImplementationOnce(
					() =>
						new Promise((_resolve, reject) => {
							rejectCurrentFn = reject;
						}),
				);
			vi.spyOn(element, "pause").mockImplementation(() => {});
			const sources = yield* createMediaElementSourcesFx(),
				failed = vi.fn();
			yield* Effect.promise(() => sources.loadFn(element, url, failed));
			yield* Effect.promise(() => sources.playFn(element));
			element.currentTime = 77;
			element.dispatchEvent(new Event("error"));
			yield* Deferred.await(rebound);
			element.dispatchEvent(new Event("loadedmetadata"));
			element.currentTime = 92;
			element.dispatchEvent(new Event("error"));
			yield* Deferred.await(reboundAgain);
			rejectOldFn(new Error("Stale play rejected."));
			yield* Effect.promise(() => Promise.resolve());
			element.dispatchEvent(new Event("loadedmetadata"));
			expect(element.currentTime).toBe(92);
			sources.pauseFn(element);
			rejectCurrentFn(new Error("Play aborted by current pause."));
			yield* Effect.promise(() => Promise.resolve());
			expect(failed).not.toHaveBeenCalled();
			expect(element.currentTime).toBe(92);
			expect(requests).toBe(3);
			yield* sources.closeFx;
		}),
);
