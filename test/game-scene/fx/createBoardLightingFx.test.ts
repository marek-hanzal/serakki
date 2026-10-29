import { Effect } from "effect";
import { Container } from "pixi.js";
import { expect, it, vi } from "vitest";
import { createBoardLightingFx } from "~/game-scene/fx/createBoardLightingFx";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { readAtmosphereLightingFn } from "~/atmosphere/fn/readAtmosphereLightingFn";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";

const field = vi.hoisted(() => ({
	updateFn: vi.fn(),
	closeFn: vi.fn(),
}));
vi.mock("~/tile-rendering/fx/createLightFieldFx", () => ({
	createLightFieldFx: () =>
		Effect.succeed({
			updateFx: (value: unknown) => Effect.sync(() => field.updateFn(value)),
			closeFx: Effect.sync(field.closeFn),
		}),
}));

it("retargets from the visible time across midnight, settles without extrapolation and rejects retired callbacks", () => {
	const tweens: Array<{
		readonly from: number;
		readonly to: number;
		readonly updateFn: (value: number) => void;
		readonly stopFn: () => void;
	}> = [];
	const driver: AnimationDriver = {
		closeFx: Effect.void,
		createSpringFx: () => Effect.die("Unexpected light spring"),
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
	const preparation: {
		runFn?: () => void;
	} = {};
	const removeBeforeRenderFn = vi.fn();
	const frames: DemandFrameLoop = {
		addBeforeRenderListenerFx: (listenerFn) =>
			Effect.sync(() => {
				preparation.runFn = listenerFn;
				return removeBeforeRenderFn;
			}),
		closeFx: Effect.void,
		flushFx: Effect.void,
		invalidateFx: Effect.void,
		reportCriticalFailureFn: () => undefined,
		scheduleAfterRenderFx: () => Effect.succeed(() => undefined),
		scheduleFx: () => Effect.succeed(() => undefined),
	};
	const application = {
		app: {
			screen: {
				width: 1280,
				height: 720,
			},
			renderer: {
				resolution: 1,
			},
		},
		stage: new Container(),
		frames,
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: Only viewport geometry and frame preparation are exercised; the light-field owner is mocked because this clock/lifecycle test owns no GPU.
	} as unknown as PixiApplicationOwner;
	let settings: AtmosphereLightingSchema.Type | undefined = DefaultAtmosphereLighting;
	const store = Effect.runSync(createMainActorStoreFx());
	const owner = Effect.runSync(
		createBoardLightingFx({
			time: 1439.9625,
			readLightingFn: () => settings,
			application,
			surface: {
				lightingContainer: new Container(),
				readLayoutFn: () => ({
					kind: "board",
					cellSize: 512,
					columns: 3,
					rows: 3,
					width: 1536,
					height: 1536,
					x: 0,
					y: 0,
				}),
			},
		}).pipe(
			Effect.provideService(AnimationDriver, driver),
			Effect.provideService(MainActorStore, store),
		),
	);
	if (preparation.runFn === undefined) throw new Error("Missing light preparation listener.");
	const prepareFn = preparation.runFn;
	prepareFn();
	expect(field.updateFn.mock.lastCall?.[0]).toMatchObject({
		ambient: owner.readFn().board,
		maxBrightness: owner.readFn().maxBrightness,
		shadowCapacity: owner.readFn().shadowCapacity,
		sources: [],
		casters: [],
	});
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
	expect(owner.readFn()).toEqual(readAtmosphereLightingFn(settings, 0.0375));
	const settled = owner.readFn();
	Effect.runSync(owner.setTimeFx(0.0375));
	expect(tweens).toHaveLength(2);
	expect(owner.readFn()).toBe(settled);
	// A different Template can change its profile without a Tick; the old tween loses admission.
	settings = {
		type: "fixed",
		maxBrightness: 0.7,
		shadowCapacity: 1,
		frame: structuredClone(DefaultAtmosphereLighting.day),
	};
	Effect.runSync(owner.setTimeFx(0.0375));
	expect(owner.readFn()).toEqual(readAtmosphereLightingFn(settings, 0.0375));
	const fixed = owner.readFn();
	second.updateFn(1200);
	expect(owner.readFn()).toBe(fixed);
	Effect.runSync(owner.setTimeFx(1));
	expect(tweens).toHaveLength(2);
	expect(owner.readFn()).toEqual(fixed);
	settings = undefined;
	Effect.runSync(owner.setTimeFx(1.0375));
	expect(second.stopFn).toHaveBeenCalledOnce();
	expect(owner.readFn().board.intensity).toBe(0);
	prepareFn();
	const callsBeforeClose = field.updateFn.mock.calls.length;
	Effect.runSync(owner.closeFx);
	Effect.runSync(owner.closeFx);
	expect(removeBeforeRenderFn).toHaveBeenCalledOnce();
	expect(field.closeFn).toHaveBeenCalledOnce();
	expect(removeBeforeRenderFn.mock.invocationCallOrder[0]).toBeLessThan(
		field.closeFn.mock.invocationCallOrder[0]!,
	);
	second.updateFn(720);
	Effect.runSync(owner.setTimeFx(720));
	prepareFn();
	expect(field.updateFn).toHaveBeenCalledTimes(callsBeforeClose);
	expect(tweens).toHaveLength(2);
});
