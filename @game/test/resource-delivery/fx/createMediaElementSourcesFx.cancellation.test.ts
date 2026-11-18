// @vitest-environment jsdom
import { Cause, Effect } from "effect";
import { expect, it, vi } from "vitest";
import { createMediaElementSourcesFx } from "~/resource-delivery/fx/createMediaElementSourcesFx";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

it("assignment acknowledges before metadata while retirement cancels the continuing stream monitor", async () => {
	const element = document.createElement("audio");
	vi.spyOn(element, "load").mockImplementation(() => {});
	const removed = vi.spyOn(element, "removeEventListener");
	const interruptedFn = vi.fn(() => {
		expect(removed.mock.calls.map(([type]) => type)).toEqual([
			"error",
			"loadedmetadata",
		]);
	});
	const failedFn = vi.fn();
	const src: MediaUrl = {
		key: "stream",
		useFx: (consumeFx) =>
			consumeFx("https://cdn.test/stream.ogg").pipe(
				Effect.onInterrupt(() => Effect.sync(interruptedFn)),
			),
	};
	const sources = Effect.runSync(createMediaElementSourcesFx());
	await sources.loadFn(element, src, failedFn);
	expect(element.src).toBe("https://cdn.test/stream.ogg");
	expect(interruptedFn).not.toHaveBeenCalled();
	Effect.runSync(sources.closeFx);
	await Promise.resolve();
	element.dispatchEvent(new Event("error"));
	element.dispatchEvent(new Event("loadedmetadata"));
	expect(interruptedFn).toHaveBeenCalledOnce();
	expect(failedFn).not.toHaveBeenCalled();
});

it("same-turn clear cancels a native stream failure before its lease starts recovery", async () => {
	const element = document.createElement("audio");
	vi.spyOn(element, "load").mockImplementation(() => {});
	const recoveringFn = vi.fn(),
		failedFn = vi.fn();
	const src: MediaUrl = {
		key: "retiring-stream",
		useFx: (consumeFx) =>
			consumeFx("https://cdn.test/retiring.ogg").pipe(
				Effect.tapError(() => Effect.sync(recoveringFn)),
			),
	};
	const sources = Effect.runSync(createMediaElementSourcesFx());
	await sources.loadFn(element, src, failedFn);
	element.dispatchEvent(new Event("error"));
	sources.clearFn(element);
	await Promise.resolve();
	expect(recoveringFn).not.toHaveBeenCalled();
	expect(failedFn).not.toHaveBeenCalled();
	Effect.runSync(sources.closeFx);
});

it("a throwing native load rejects assignment and remains a recoverable failure for the lease", async () => {
	const element = document.createElement("audio");
	const failure = new Error("Native load failed.");
	vi.spyOn(element, "load").mockImplementation(() => {
		throw failure;
	});
	const observed: unknown[] = [],
		failedFn = vi.fn();
	const src: MediaUrl = {
		key: "rejected-stream",
		useFx: (consumeFx) =>
			consumeFx("https://cdn.test/rejected.ogg").pipe(
				Effect.tapError((error) => Effect.sync(() => observed.push(error))),
			),
	};
	const sources = Effect.runSync(createMediaElementSourcesFx());
	await expect(sources.loadFn(element, src, failedFn)).rejects.toThrow(
		"Media source acquisition failed.",
	);
	expect(observed).toHaveLength(1);
	expect(observed[0]).toBeInstanceOf(Cause.UnknownError);
	expect(observed[0]).toHaveProperty("cause", failure);
	expect(failedFn).toHaveBeenCalledOnce();
	Effect.runSync(sources.closeFx);
});
