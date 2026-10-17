// @vitest-environment jsdom
import { Clock, Effect } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, vi } from "vitest";
import { createSignedAccessFx } from "~/signed-access/fx/createSignedAccessFx";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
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
			let requests = 0;
			const lease = yield* createSignedAccessFx({
				keyFn: (key: string) => key,
				acquireFx: (keys) =>
					Effect.gen(function* () {
						requests += 1;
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
			yield* TestClock.adjust(3_600_001);
			yield* Effect.promise(() =>
				act(async () => {
					image.dispatchEvent(new Event("error"));
				}),
			);
			expect(image.src).toBe("https://cdn.test/2.avif");
			image.dispatchEvent(new Event("load"));
			expect(requests).toBe(2);
			expect(failed).not.toHaveBeenCalled();
			yield* Effect.promise(() => act(async () => root.unmount()));
			roots.splice(roots.indexOf(root), 1);
		}),
);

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
