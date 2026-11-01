import type { AtmosphereEnvironment } from "~/atmosphere/type/AtmosphereEnvironment";
import { sampleAtmosphereEnvironmentFn } from "~/atmosphere/fn/sampleAtmosphereEnvironmentFn";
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
vi.mock("~/tile-rendering/fx/createAtmosphereBloomFx", () => ({
	createAtmosphereBloomFx: () =>
		Effect.succeed({
			updateFx: () => Effect.void,
			closeFx: Effect.void,
		}),
}));

it("retargets from the visible time across midnight, settles without extrapolation and rejects retired callbacks", () => {
	const tweens: Array<{
		readonly from: number;
		readonly durationMs: number;
		readonly to: number;
		readonly updateFn: (value: number) => void;
		readonly stopFn: () => void;
		readonly completeFn?: () => void;
	}> = [];
	const driver: AnimationDriver = {
		closeFx: Effect.void,
		createSpringFx: () => Effect.die("Unexpected light spring"),
		startTweenFx: ({ from, to, onUpdateFn, onCompleteFn, durationMs, curve }) =>
			Effect.sync(() => {
				expect(curve).toEqual({
					kind: "linear",
				});
				const stopFn = vi.fn();
				tweens.push({
					durationMs,
					from,
					to,
					updateFn: onUpdateFn,
					completeFn: onCompleteFn,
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
	let transition: AtmosphereEnvironment["transition"];
	let boardWidth = 1536;
	const store = Effect.runSync(createMainActorStoreFx());
	const owner = Effect.runSync(
		createBoardLightingFx({
			time: 1439.9625,
			readEnvironmentFn: () => ({
				lighting: settings,
				transition,
			}),
			application,
			surface: {
				lightingContainer: new Container(),
				bloomContainer: new Container(),
				readLayoutFn: () => ({
					kind: "board",
					cellSize: 512,
					columns: 3,
					rows: 3,
					width: boardWidth,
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
		lighting: {
			size: 33,
		},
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

	// Resizing a paused Board updates the world-space front before rendering, without waiting for another clock Tick.
	Effect.runSync(owner.setTimeFx(405));
	boardWidth = 3584;
	prepareFn();
	expect(field.updateFn.mock.lastCall?.[0].lighting.sampleFn(0.1, 0.9)).toEqual(
		readAtmosphereLightingFn(settings, 405, {
			x: 0.1,
			y: 0.9,
			aspectRatio: 3584 / 1536,
		}),
	);
	boardWidth = 1536;
	// A different Space can change its profile without a Tick; the old tween loses admission.
	settings = {
		type: "fixed",
		shadowCapacity: 1,
		frame: {
			...structuredClone(DefaultAtmosphereLighting.day),
			maxBrightness: 0.7,
		},
	};
	Effect.runSync(owner.setTimeFx(0.0375));
	expect(owner.readFn()).toEqual(readAtmosphereLightingFn(settings, 0.0375));
	const fixed = owner.readFn();
	second.updateFn(1200);
	expect(owner.readFn()).toBe(fixed);
	Effect.runSync(owner.setTimeFx(1));
	expect(tweens).toHaveLength(2);
	expect(owner.readFn()).toEqual(fixed);
	prepareFn();
	const fixedGround = field.updateFn.mock.lastCall?.[0].lighting.ground;
	Effect.runSync(owner.refreshFx);
	prepareFn();
	expect(field.updateFn.mock.lastCall?.[0].lighting.ground).toBe(fixedGround);
	// Grading alone must invalidate the spatial LUT even when incident light and its ceiling stay unchanged.
	settings = {
		...settings,
		frame: {
			...settings.frame,
			saturation: 0,
		},
	};
	Effect.runSync(owner.setTimeFx(1));
	prepareFn();
	expect(field.updateFn.mock.lastCall?.[0].lighting.ground).not.toBe(fixedGround);
	expect(field.updateFn.mock.lastCall?.[0].lighting.sampleFn(0.5, 0.5).saturation).toBe(0);
	// An active command interpolates independently of the fixed target; a new Tick cannot freeze its final partial frame.
	const from = settings;
	settings = {
		...settings,
		frame: {
			...settings.frame,
			saturation: 2,
			board: {
				color: "#0000FF",
				intensity: 0.2,
			},
		},
	};
	const sweep = {
		angle: null,
		softness: 0.3,
		irregularity: 0,
	};
	transition = {
		from,
		progress: 0,
		sweep,
	};
	Effect.runSync(owner.setTimeFx(1));
	transition = {
		...transition,
		progress: 0.5,
	};
	Effect.runSync(owner.setTimeFx(2));
	const command = tweens[2]!;
	command.updateFn((command.from + command.to) / 2);
	expect(owner.readFn().saturation).toBeCloseTo(0.3125);
	expect(owner.readFn().board.intensity).toBeCloseTo(
		sampleAtmosphereEnvironmentFn(
			{
				lighting: settings,
				transition: {
					from,
					progress: 0.25,
					sweep,
				},
			},
			1,
		).board.intensity,
		8,
	);
	command.updateFn(command.to);
	transition = undefined;
	Effect.runSync(owner.setTimeFx(2.0375));
	const finish = tweens[3]!;
	finish.updateFn((finish.from + finish.to) / 2);
	Effect.runSync(owner.setTimeFx(2.075));
	expect(finish.stopFn).toHaveBeenCalledOnce();
	const continued = tweens[4]!;
	continued.updateFn(continued.to);
	expect(owner.readFn()).toEqual(readAtmosphereLightingFn(settings, 2.075));
	Effect.runSync(owner.setTimeFx(2.1125));
	expect(tweens).toHaveLength(5);
	// A source-side Sun still moves after the command front has passed the Board center.
	settings = {
		type: "fixed",
		shadowCapacity: 1,
		frame: {
			...DefaultAtmosphereLighting.day,
			body: undefined,
		},
	};
	transition = {
		from: DefaultAtmosphereLighting,
		progress: 0.7,
		sweep: {
			angle: 0,
			softness: 0.3,
			irregularity: 0,
		},
	};
	Effect.runSync(owner.setTimeFx(600));
	prepareFn();
	const beforeRetime = field.updateFn.mock.lastCall?.[0].lighting;
	expect(owner.readFn().bodies).toEqual([]);
	Effect.runSync(owner.setTimeFx(660));
	prepareFn();
	const afterRetime = field.updateFn.mock.lastCall?.[0].lighting;
	expect(afterRetime.ground).toBe(beforeRetime.ground);
	expect(afterRetime.sampleFn(1, 0.5).bodies).not.toEqual(beforeRetime.sampleFn(1, 0.5).bodies);
	expect(afterRetime.bodyKey).not.toEqual(beforeRetime.bodyKey);
	// A fresh resolved palette array must retain canonical source identity across Tick interpolation.
	const source = {
		atmospheres: [
			{
				atmosphereUid: "sun",
				weight: 1,
			},
		],
	};
	const paletteFn = () => ({
		source,
		atmospheres: [
			{
				lighting: DefaultAtmosphereLighting,
				weight: 1,
			},
		],
	});
	transition = {
		blend: paletteFn(),
		progress: 0.1,
		sweep,
	};
	Effect.runSync(owner.setTimeFx(600));
	tweens.at(-1)!.updateFn(tweens.at(-1)!.to);
	tweens.at(-1)!.completeFn?.();
	prepareFn();
	const paletteBefore = field.updateFn.mock.lastCall?.[0].lighting;
	transition = {
		...transition,
		blend: paletteFn(),
		progress: 0.2,
	};
	const tweenCount = tweens.length;
	Effect.runSync(owner.setTimeFx(600.0375));
	expect(tweens).toHaveLength(tweenCount + 1);
	tweens.at(-1)!.updateFn(tweens.at(-1)!.to);
	Effect.runSync(owner.setTimeFx(660));
	prepareFn();
	expect(field.updateFn.mock.lastCall?.[0].lighting.bodyKey).not.toEqual(paletteBefore.bodyKey);
	// Retargeting during an unfinished renderer tween retains the actual visible field and coalesces the latest commit.
	transition = {
		...transition!,
		progress: 0.8,
	};
	Effect.runSync(owner.setTimeFx(660.0375));
	const inFlight = tweens.at(-1)!;
	inFlight.updateFn((inFlight.from + inFlight.to) / 2);
	const displayed = owner.readFn();
	const oldTarget = settings;
	settings = {
		...settings!,
		frame: {
			...DefaultAtmosphereLighting.day,
			board: {
				color: "#00FF00",
				intensity: 0.4,
			},
		},
	};
	const newSource = {
		atmospheres: [
			{
				atmosphereUid: "sun",
				weight: 0.104,
			},
			{
				atmosphereUid: "old",
				weight: 0.896,
			},
		],
	};
	transition = {
		blend: {
			source: newSource,
			atmospheres: [
				{
					lighting: DefaultAtmosphereLighting,
					weight: 0.104,
				},
				{
					lighting: oldTarget,
					weight: 0.896,
				},
			],
		},
		progress: 0,
		sweep,
	};
	const beforeRetargetCount = tweens.length;
	Effect.runSync(owner.setTimeFx(660.0375));
	expect(owner.readFn()).toBe(displayed);
	expect(tweens).toHaveLength(beforeRetargetCount);
	expect(inFlight.stopFn).not.toHaveBeenCalled();
	// A second committed retarget includes work the outgoing visual tween has not displayed.
	const latestSource = {
		atmospheres: [
			{
				atmosphereUid: "sun",
				weight: 0.08,
			},
			{
				atmosphereUid: "old",
				weight: 0.8,
			},
			{
				atmosphereUid: "new",
				weight: 0.12,
			},
		],
	};
	transition = {
		...transition,
		blend: {
			...transition.blend!,
			source: latestSource,
			atmospheres: [
				{
					lighting: DefaultAtmosphereLighting,
					weight: 0.08,
				},
				{
					lighting: oldTarget,
					weight: 0.8,
				},
				{
					lighting: settings,
					weight: 0.12,
				},
			],
		},
	};
	Effect.runSync(owner.setTimeFx(660.075));
	expect(owner.readFn()).toBe(displayed);
	inFlight.updateFn(inFlight.to);
	inFlight.completeFn?.();
	expect(tweens).toHaveLength(beforeRetargetCount + 1);
	const drain = tweens.at(-1)!;
	const drainStart = owner.readFn();
	transition = {
		...transition,
		progress: 0.1,
	};
	const beforeFirstFrameCount = tweens.length;
	Effect.runSync(owner.setTimeFx(660.1125));
	expect(tweens).toHaveLength(beforeFirstFrameCount);
	expect(drain.stopFn).not.toHaveBeenCalled();
	expect(owner.readFn()).toBe(drainStart);

	drain.updateFn(drain.from);
	expect(owner.readFn()).toEqual(drainStart);
	drain.updateFn((drain.from + drain.to) / 2);
	expect(owner.readFn().board.color).not.toBe(drainStart.board.color);
	drain.updateFn(drain.to);
	drain.completeFn?.();
	const latestDrain = tweens.at(-1)!;
	latestDrain.updateFn(latestDrain.to);
	latestDrain.completeFn?.();
	// Canonical completion may precede the final 100ms display frame. A new plain command must drain it.
	const completedTarget = settings;
	transition = undefined;
	Effect.runSync(owner.setTimeFx(2.15));
	const completing = tweens.at(-1)!;
	completing.updateFn((completing.from + completing.to) / 2);
	const beforePlainCommand = owner.readFn();
	const countBeforePlain = tweens.length;
	settings = from;
	transition = {
		from: completedTarget,
		progress: 0,
		sweep,
	};
	Effect.runSync(owner.setTimeFx(2.15));
	expect(owner.readFn()).toBe(beforePlainCommand);
	expect(tweens).toHaveLength(countBeforePlain);
	expect(completing.stopFn).not.toHaveBeenCalled();
	completing.updateFn(completing.to);
	completing.completeFn?.();
	expect(tweens).toHaveLength(countBeforePlain + 1);
	const plainDrain = tweens.at(-1)!;
	plainDrain.updateFn(plainDrain.to);
	plainDrain.completeFn?.();
	transition = undefined;
	settings = undefined;
	Effect.runSync(owner.setTimeFx(2.15));
	expect(second.stopFn).toHaveBeenCalledOnce();
	expect(owner.readFn().board.intensity).toBe(0);
	for (const tween of tweens) expect(tween.durationMs).toBe(100);
	prepareFn();
	const callsBeforeClose = field.updateFn.mock.calls.length;
	const tweensBeforeClose = tweens.length;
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
	expect(tweens).toHaveLength(tweensBeforeClose);
});
