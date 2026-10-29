import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { createBoardLightingFx } from "~/game-scene/fx/createBoardLightingFx";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { readAtmosphereLightingFn } from "~/atmosphere/fn/readAtmosphereLightingFn";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import type { AtmosphereLighting } from "~/atmosphere/type/AtmosphereLighting";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";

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
	let settings: AtmosphereLightingSchema.Type | undefined = DefaultAtmosphereLighting;
	const applyFn = vi.fn<(value: AtmosphereLighting) => void>();
	const store = Effect.runSync(createMainActorStoreFx());
	const owner = Effect.runSync(
		createBoardLightingFx({
			time: 1439.9625,
			readLightingFn: () => settings,
			applyLightingFx: (value) => Effect.sync(() => applyFn(value)),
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
		readAtmosphereLightingFn(settings, 0.0375).shadows.night.offset,
		12,
	);
	const settled = owner.readFn();
	Effect.runSync(owner.setTimeFx(0.0375));
	expect(tweens).toHaveLength(2);
	expect(owner.readFn()).toBe(settled);
	// A different Template can change its profile without a Tick; the old tween loses admission.
	settings = {
		type: "fixed",
		frame: structuredClone(DefaultAtmosphereLighting.day),
		variation: {
			...DefaultAtmosphereLighting.variation,
			cycles: 0,
		},
		position: {
			x: 0.2,
			y: 0.3,
			angle: -20,
		},
		shadowOffset: 0.4,
	};
	Effect.runSync(owner.setTimeFx(0.0375));
	expect(owner.readFn().day.offset).toBe(0.4);
	const fixed = owner.readFn();
	second.updateFn(1200);
	expect(owner.readFn()).toBe(fixed);
	Effect.runSync(owner.setTimeFx(1));
	expect(tweens).toHaveLength(2);
	expect(owner.readFn()).toEqual(fixed);
	// An interior keeps its fixed colors and shadows while its light mask follows the same tween.
	settings = {
		...settings,
		variation: structuredClone(DefaultAtmosphereLighting.variation),
	};
	Effect.runSync(owner.setTimeFx(1));
	Effect.runSync(owner.setTimeFx(1.0375));
	const third = tweens[2]!;
	expect(third.from).toBe(1);
	expect(third.to).toBeCloseTo(1.0375, 8);
	third.updateFn(1.01875);
	expect(applyFn.mock.lastCall?.[0].variation?.phase).toBeCloseTo(
		(1.01875 / 1440) * Math.PI * 2 * settings.variation.cycles,
		12,
	);
	expect(owner.readFn()).toEqual(fixed);
	settings = undefined;
	Effect.runSync(owner.setTimeFx(1.0375));
	expect(third.stopFn).toHaveBeenCalledOnce();
	expect(owner.readFn().day.alpha).toBe(0);
	expect(owner.readFn().night.alpha).toBe(0);
	const callsBeforeClose = applyFn.mock.calls.length;
	Effect.runSync(owner.closeFx);
	expect(second.stopFn).toHaveBeenCalledOnce();
	second.updateFn(720);
	Effect.runSync(owner.setTimeFx(720));
	expect(applyFn).toHaveBeenCalledTimes(callsBeforeClose);
	expect(tweens).toHaveLength(3);
});
