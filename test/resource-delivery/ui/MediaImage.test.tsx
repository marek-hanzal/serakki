// @vitest-environment jsdom
import { Cause, Clock, Context, Effect, Layer, Option } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createSignedAccessFx } from "~/signed-access/fx/createSignedAccessFx";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const ExecutionHost = Context.Service<object>("MediaImage.test.host");
const selectedHost = {};
beforeAll(() =>
	Effect.runSync(RendererRuntime.installFx(Layer.succeed(ExecutionHost, selectedHost))),
);
afterAll(() => RendererRuntime.dispose());
const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

it.effect(
	"a lazy DOM image whose first request outlives its grant reloads through the shared lease",
	() =>
		Effect.gen(function* () {
			const clock = yield* Clock.Clock;
			const observedHosts: Array<object | undefined> = [];
			let requests = 0;
			const lease = yield* createSignedAccessFx({
				keyFn: (key: string) => key,
				acquireFx: (keys) =>
					Effect.gen(function* () {
						requests += 1;
						const context = yield* Effect.context<never>();
						observedHosts.push(
							Option.getOrUndefined(Context.getOption(context, ExecutionHost)),
						);
						const now = yield* clock.currentTimeMillis;
						return keys.map(() => ({
							url: `https://cdn.test/${requests}.avif`,
							expiresAt: Math.floor(now / 1000) + 3600,
						}));
					}),
			});
			const src: MediaUrl = {
				key: "image",
				useFx: (consumeFx) =>
					lease.useFx("image", (grant) => consumeFx(grant.url), {
						retryRead: true,
					}),
			};
			const failed = vi.fn(),
				host = document.createElement("div");
			document.body.append(host);
			const root = createRoot(host);
			roots.push(root);
			yield* Effect.promise(() =>
				act(async () =>
					root.render(
						<MediaImage
							src={src}
							loading="lazy"
							onFailureFn={failed}
						/>,
					),
				),
			);
			const image = host.querySelector("img");
			if (image === null) throw new Error("Image missing.");
			expect(image.src).toBe("https://cdn.test/1.avif");
			expect(observedHosts[0]).toBe(selectedHost);
			yield* TestClock.adjust(3_600_001);
			yield* Effect.promise(() =>
				act(async () => {
					image.dispatchEvent(new Event("error"));
				}),
			);
			expect(image.src).toBe("https://cdn.test/2.avif");
			image.dispatchEvent(new Event("load"));
			expect(requests).toBe(2);
			expect(observedHosts[1]).toBe(selectedHost);
			expect(failed).not.toHaveBeenCalled();
			yield* Effect.promise(() => act(async () => root.unmount()));
			roots.splice(roots.indexOf(root), 1);
		}),
);

it("replacement interrupts a pending native image read in the renderer Context", async () => {
	const interruptedHosts: Array<object | undefined> = [];
	const failed = vi.fn();
	const old: MediaUrl = {
		key: "pending",
		useFx: (consumeFx) =>
			consumeFx("https://cdn.test/pending.avif").pipe(
				Effect.onInterrupt(() =>
					Effect.contextWith((context: Context.Context<never>) =>
						Effect.sync(() => {
							interruptedHosts.push(
								Option.getOrUndefined(Context.getOption(context, ExecutionHost)),
							);
						}),
					),
				),
			),
	};
	const current: MediaUrl = {
		key: "replacement",
		useFx: (consumeFx) => consumeFx("https://cdn.test/replacement.avif"),
	};
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	roots.push(root);
	await act(async () =>
		root.render(
			<MediaImage
				src={old}
				onFailureFn={failed}
			/>,
		),
	);
	const image = host.querySelector("img");
	if (image === null) throw new Error("Image missing.");
	expect(image.src).toBe("https://cdn.test/pending.avif");
	await act(async () =>
		root.render(
			<MediaImage
				src={current}
				onFailureFn={failed}
			/>,
		),
	);
	expect(interruptedHosts).toHaveLength(1);
	expect(interruptedHosts[0]).toBe(selectedHost);
	expect(image.src).toBe("https://cdn.test/replacement.avif");
	await act(async () => image.dispatchEvent(new Event("load")));
	expect(failed).not.toHaveBeenCalled();
});

it.effect("a settled failure from a replaced source cannot report failure of the new image", () =>
	Effect.gen(function* () {
		const oldFailure = vi.fn(),
			currentFailure = vi.fn();
		const old: MediaUrl = {
			key: "old",
			useFx: () => Effect.fail(new Error("Old image failed.")),
		};
		const current: MediaUrl = {
			key: "current",
			useFx: (consumeFx) => consumeFx("https://cdn.test/new.avif"),
		};
		const host = document.createElement("div");
		document.body.append(host);
		const root = createRoot(host);
		roots.push(root);
		yield* Effect.promise(async () => {
			act(() =>
				root.render(
					<MediaImage
						src={old}
						onFailureFn={oldFailure}
					/>,
				),
			);
			act(() =>
				root.render(
					<MediaImage
						src={current}
						onFailureFn={currentFailure}
					/>,
				),
			);
			await Promise.resolve();
		});
		expect(host.querySelector("img")?.src).toBe("https://cdn.test/new.avif");
		expect(oldFailure).not.toHaveBeenCalled();
		expect(currentFailure).not.toHaveBeenCalled();
	}),
);

it("same-turn unmount cancels native image failure before its lease starts recovery", async () => {
	const recoveringFn = vi.fn(),
		failedFn = vi.fn();
	const src: MediaUrl = {
		key: "retiring-image",
		useFx: (consumeFx) =>
			consumeFx("https://cdn.test/retiring.avif").pipe(
				Effect.tapError(() => Effect.sync(recoveringFn)),
			),
	};
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	roots.push(root);
	await act(async () =>
		root.render(
			<MediaImage
				src={src}
				onFailureFn={failedFn}
			/>,
		),
	);
	const image = host.querySelector("img");
	if (image === null) throw new Error("Image missing.");
	const removed = vi.spyOn(image, "removeEventListener");
	await act(async () => {
		image.dispatchEvent(new Event("error"));
		root.unmount();
	});
	roots.splice(roots.indexOf(root), 1);
	expect(recoveringFn).not.toHaveBeenCalled();
	expect(failedFn).not.toHaveBeenCalled();
	expect(image.getAttribute("src")).toBeNull();
	expect(removed.mock.calls.map(([type]) => type)).toEqual(
		expect.arrayContaining([
			"load",
			"error",
		]),
	);
});

it("a throwing native image assignment remains a recoverable failure for the lease", async () => {
	const failure = new Error("Native image assignment failed.");
	const observed: unknown[] = [],
		failedFn = vi.fn();
	const src: MediaUrl = {
		key: "rejected-image",
		useFx: (consumeFx) =>
			consumeFx("https://cdn.test/rejected.avif").pipe(
				Effect.tapError((error) => Effect.sync(() => observed.push(error))),
			),
	};
	const setter = vi.spyOn(HTMLImageElement.prototype, "src", "set").mockImplementation(() => {
		throw failure;
	});
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	roots.push(root);
	try {
		await act(async () =>
			root.render(
				<MediaImage
					src={src}
					onFailureFn={failedFn}
				/>,
			),
		);
		expect(observed).toHaveLength(1);
		expect(observed[0]).toBeInstanceOf(Cause.UnknownError);
		expect(observed[0]).toHaveProperty("cause", failure);
		expect(failedFn).toHaveBeenCalledOnce();
	} finally {
		setter.mockRestore();
	}
});
