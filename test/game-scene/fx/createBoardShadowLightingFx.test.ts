import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { createBoardShadowLightingFx } from "~/game-scene/fx/createBoardShadowLightingFx";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { readArtworkShadowLightingFn } from "~/tile-rendering/fn/readArtworkShadowLightingFn";
const palette = {
	shadow: 0x211525,
	nightShadow: 0x163553,
};

it("retargets from the visible time across midnight, settles without extrapolation and rejects retired callbacks", () => {
	const tweens: Array<{
		readonly from: number;
		readonly to: number;
		readonly updateFn: (value: number) => void;
		readonly stopFn: () => void;
	}> = [];
	const driver: AnimationDriver = {
		closeFx: Effect.void,
		createSpringFx: () => Effect.die("Unexpected shadow spring"),
		startTweenFx: ({ from, to, onUpdateFn, durationMs, curve }) =>
			Effect.sync(() => {
				expect(durationMs).toBe(100);
				expect(curve).toEqual({
					kind: "linear",
				});
				const stopFn = vi.fn();
				tweens.push({
					from,
					to,
					updateFn: onUpdateFn,
					stopFn,
				});
				return {
					stopFx: Effect.sync(stopFn),
				};
			}),
	};
	const store = Effect.runSync(createMainActorStoreFx());
	const owner = Effect.runSync(
		createBoardShadowLightingFx({
			time: 1439.9625,
			readPaletteFn: () => palette,
		}).pipe(
			Effect.provideService(AnimationDriver, driver),
			Effect.provideService(MainActorStore, store),
		),
	);
	Effect.runSync(owner.setTimeFx(0));
	const first = tweens[0]!;
	expect(first.from).toBe(1439.9625);
	expect(first.to).toBe(1440);
	first.updateFn(1439.98);
	Effect.runSync(owner.setTimeFx(0.0375));
	const second = tweens[1]!;
	expect(first.stopFn).toHaveBeenCalledOnce();
	expect(second.from).toBe(1439.98);
	expect(second.to).toBeCloseTo(1440.0375, 8);
	const beforeStale = owner.readFn();
	first.updateFn(1440);
	expect(owner.readFn()).toBe(beforeStale);
	second.updateFn(second.to);
	expect(owner.readFn().night.offset).toBeCloseTo(
		readArtworkShadowLightingFn(0.0375, palette).night.offset,
		12,
	);
	const settled = owner.readFn();
	Effect.runSync(owner.setTimeFx(0.0375));
	expect(tweens).toHaveLength(2);
	expect(owner.readFn()).toBe(settled);
	Effect.runSync(owner.closeFx);
	expect(second.stopFn).toHaveBeenCalledOnce();
	second.updateFn(720);
	Effect.runSync(owner.setTimeFx(720));
	expect(owner.readFn()).toBe(settled);
	expect(tweens).toHaveLength(2);
});
