import type { AtmosphereEnvironment } from "~/atmosphere/type/AtmosphereEnvironment";
import { sampleAtmosphereEnvironmentFn } from "~/atmosphere/fn/sampleAtmosphereEnvironmentFn";
import { Effect } from "effect";
import { Group, Mesh, BufferGeometry, MeshBasicNodeMaterial, Quaternion } from "three/webgpu";
import { expect, it, vi } from "vitest";
import { createBoardLightingFx } from "~/game-scene/fx/createBoardLightingFx";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { readAtmosphereLightingFn } from "~/atmosphere/fn/readAtmosphereLightingFn";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { advanceGameTimeFn } from "~/game-time/fn/advanceGameTimeFn";
import type { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";

const field = vi.hoisted(() => ({
	updateFn: vi.fn(),
	closeFn: vi.fn(),
	captureFn: vi.fn(),
	fogFn: vi.fn(),
}));
vi.mock("~/tile-rendering/fx/createLightFieldFx", () => ({
	createLightFieldFx: () =>
		Effect.succeed({
			readSourceVersionFn: () => 0,
			captureFx: Effect.sync(field.captureFn),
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

const fixedLightingFn = (
	frame: AtmosphereLightingFrameSchema.Type,
): AtmosphereLightingSchema.Type => ({
	shadowCapacity: 1,
	frames: [
		{
			uid: "point-0",
			title: "All day",
			time: 0,
			blend: {
				duration: 0,
				angle: null,
				irregularity: 0,
			},
			frame,
		},
	],
});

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
		prepareFx: Effect.void,
		flushFx: Effect.void,
		invalidateFx: Effect.void,
		reportCriticalFailureFn: () => undefined,
		scheduleAfterRenderFx: () => Effect.succeed(() => undefined),
		scheduleFx: () => Effect.succeed(() => undefined),
	};
	const application = {
		screen: {
			width: 1280,
			height: 720,
		},
		view: {
			x: 0,
			y: 0,
			scale: 1,
		},
		billboardQuaternion: new Quaternion(),
		atmosphereFog: {
			updateFx: (frame: unknown) => Effect.sync(() => field.fogFn(frame)),
			closeFx: Effect.void,
		},
		atmosphereBloom: {
			updateFx: () => Effect.void,
		},
		stage: new Group(),
		frames,
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: Only viewport geometry and frame preparation are exercised; the light-field owner is mocked because this clock/lifecycle test owns no GPU.
	} as unknown as SceneApplication;
	const day = DefaultAtmosphereLighting.frames.find(({ time }) => time === 450)?.frame;
	if (day === undefined) throw new Error("Missing outdoor daylight fixture.");
	const timeline: AtmosphereLightingSchema.Type = {
		...DefaultAtmosphereLighting,
		frames: DefaultAtmosphereLighting.frames.map((point) => ({
			...point,
			blend: {
				...point.blend,
				duration: point.time === 720 ? 0 : point.blend.duration,
			},
			frame: {
				...point.frame,
				...(point.time === 0
					? {
							boardOcclusionColor: "#133058",
						}
					: {}),
				...(point.time === 360
					? {
							fog: {
								ambientColor: "#D9E4EC",
								density: 0.65,
								height: 0.7,
							},
							boardOcclusionColor: "#E19480",
						}
					: {}),
				...(point.time === 720
					? {
							boardOcclusionColor: "#201B50",
						}
					: {}),
			},
		})),
	};
	const bodySweep: AtmosphereLightingSchema.Type = {
		shadowCapacity: 1,
		frames: [
			{
				uid: "point-450",
				title: "Point 450",
				time: 450,
				blend: {
					duration: 0,
					angle: null,
					irregularity: 0,
				},
				frame: day,
			},
			{
				uid: "point-720",
				title: "Point 720",
				time: 720,
				blend: {
					duration: 45,
					angle: null,
					irregularity: 0,
				},
				frame: {
					...day,
					body: {
						...day.body,
						angle: 225,
					},
				},
			},
		],
	};
	let settings: AtmosphereLightingSchema.Type | undefined = timeline;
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
				ground: new Mesh(new BufferGeometry(), new MeshBasicNodeMaterial()),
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
	// Directional body changes reuse uniform energy data while old samplers keep their exact bodies.
	settings = bodySweep;
	Effect.runSync(owner.setStaticTimeFx(690));
	prepareFn();
	const uniformGround = field.updateFn.mock.lastCall?.[0].lighting.ground;
	const previousSampleFn = field.updateFn.mock.lastCall?.[0].lighting.sampleFn;
	Effect.runSync(owner.setStaticTimeFx(691));
	prepareFn();
	expect(field.updateFn.mock.lastCall?.[0].lighting.ground).toBe(uniformGround);
	expect(previousSampleFn(0.1, 0.9)).toEqual(readAtmosphereLightingFn(bodySweep, 690));
	expect(field.updateFn.mock.lastCall?.[0].lighting.sampleFn(0.1, 0.9)).toEqual(
		readAtmosphereLightingFn(bodySweep, 691),
	);
	expect(field.updateFn.mock.lastCall?.[0].lighting.sampleFn(0.1, 0.9).bodies).not.toEqual(
		previousSampleFn(0.1, 0.9).bodies,
	);
	settings = timeline;
	Effect.runSync(owner.setStaticTimeFx(1439.9625));
	Effect.runSync(owner.setTimeFx(0, 100));
	const first = tweens[0]!;
	expect(first.from).toBe(1439.9625);
	expect(first.to).toBe(1440);
	first.updateFn(1439.98);
	Effect.runSync(owner.setTimeFx(0.0375, 100));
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

	let frame: GameSceneFrame = {
		publicationId: 0,
		throughSequence: 0,
		simulationStep: 64,
		worldTime: 719.9625,
		presentation: "continue",
		hints: [],
		board: {
			boardEpoch: 0,
			space: "home",
			spaceUid: "home",
			navigationNotice: null,
			actors: [],
			deliveries: [],
			environment: {
				atmosphereUid: "atmosphere:default",
				assignmentRevision: 0,
			},
		},
	};
	Effect.runSync(owner.applyFrameFx(frame));
	expect(tweens).toHaveLength(2);
	const beforeNoon = owner.readFn();
	frame = {
		...frame,
		publicationId: 1,
		simulationStep: 65,
		worldTime: advanceGameTimeFn(frame.worldTime),
	};
	Effect.runSync(owner.applyFrameFx(frame));
	const noon = tweens[2];
	if (noon === undefined) throw new Error("Missing Noon Tick display tween.");
	expect(noon.durationMs).toBe(100);
	noon.updateFn((noon.from + noon.to) / 2);
	expect(owner.readFn()).toEqual(beforeNoon);
	noon.updateFn(noon.to);
	noon.completeFn?.();
	expect(owner.readFn().boardOcclusionColor).toBe(0x201b50);

	// A Tick received during a clock jump resumes the timeline without recurring shadow crossfades.
	const assignedTime = 511.1234;
	frame = {
		...frame,
		publicationId: 2,
		worldTime: assignedTime,
	};
	Effect.runSync(owner.applyFrameFx(frame));
	const jump = tweens.at(-1)!;
	jump.updateFn((jump.from + jump.to) / 2);
	frame = {
		...frame,
		publicationId: frame.publicationId + 1,
		simulationStep: frame.simulationStep + 1,
		worldTime: advanceGameTimeFn(frame.worldTime),
	};
	Effect.runSync(owner.applyFrameFx(frame));
	jump.updateFn(jump.to);
	expect(owner.readFn()).toEqual(readAtmosphereLightingFn(settings, assignedTime));
	jump.completeFn?.();
	for (let tick = 0; tick < 12; tick++) {
		const resumed = tweens.at(-1)!;
		resumed.updateFn((resumed.from + resumed.to) / 2);
		expect(owner.readFn().bodies).toHaveLength(1);
		expect(owner.readFn().bodies[0]?.strength).toBeCloseTo(day.body.strength);
		frame = {
			...frame,
			publicationId: frame.publicationId + 1,
			simulationStep: frame.simulationStep + 1,
			worldTime: advanceGameTimeFn(frame.worldTime),
		};
		Effect.runSync(owner.applyFrameFx(frame));
		resumed.updateFn(resumed.to);
		resumed.completeFn?.();
	}
	// New rooms settle before capture; later coalesced Ticks and hint resets retain clock continuity.
	settings = fixedLightingFn({
		...day,
		body: {
			strength: 0,
			angle: 0,
		},
	});
	frame = {
		...frame,
		board: {
			...frame.board,
			boardEpoch: 1,
		},
	};
	const beforeArrivalCount = tweens.length;
	Effect.runSync(owner.applyFrameFx(frame));
	expect(owner.readFn()).toEqual(readAtmosphereLightingFn(settings, frame.worldTime));
	settings = timeline;
	frame = {
		...frame,
		board: {
			...frame.board,
			boardEpoch: 2,
		},
	};
	Effect.runSync(owner.applyFrameFx(frame));
	expect(tweens).toHaveLength(beforeArrivalCount);
	expect(owner.readFn()).toEqual(readAtmosphereLightingFn(settings, frame.worldTime));
	prepareFn();
	expect(field.updateFn.mock.lastCall?.[0].lighting.shadowProgress).toBeUndefined();
	for (const presentation of [
		"continue",
		"reset",
	] as const) {
		frame = {
			...frame,
			publicationId: frame.publicationId + 1,
			simulationStep: frame.simulationStep + 2,
			worldTime: advanceGameTimeFn(frame.worldTime, 2),
			presentation,
		};
		Effect.runSync(owner.applyFrameFx(frame));
		const resumed = tweens.at(-1)!;
		expect(resumed.durationMs).toBe(100);
		resumed.updateFn((resumed.from + resumed.to) / 2);
		expect(owner.readFn().bodies).toHaveLength(1);
		expect(owner.readFn().bodies[0]?.strength).toBeCloseTo(day.body.strength);
		resumed.updateFn(resumed.to);
		resumed.completeFn?.();
	}
	Effect.runSync(owner.setStaticTimeFx(0.0375));

	// Resizing a paused Board updates the world-space front before rendering, without waiting for another clock Tick.
	Effect.runSync(owner.setTimeFx(359.9));
	const outgoing = tweens.at(-1)!;
	outgoing.updateFn((outgoing.from + outgoing.to) / 2);
	prepareFn();
	const visibleColor = owner.readFn();
	const visiblePoint = field.updateFn.mock.lastCall?.[0].lighting.sampleFn(0.125, 0.875);
	const beforeAssignmentCount = tweens.length;
	Effect.runSync(owner.setTimeFx(710));
	const immediate = tweens.at(-1)!;
	expect(tweens).toHaveLength(beforeAssignmentCount + 1);
	expect(immediate.durationMs).toBe(300);
	expect(outgoing.stopFn).toHaveBeenCalledOnce();
	outgoing.updateFn(outgoing.to);
	outgoing.completeFn?.();
	expect(owner.readFn()).toBe(visibleColor);
	immediate.updateFn(immediate.from);
	expect(owner.readFn().board).toEqual(visibleColor.board);
	expect(owner.readFn().boardOcclusionColor).toBe(visibleColor.boardOcclusionColor);
	expect(owner.readFn().fog).toEqual(visibleColor.fog);
	prepareFn();
	expect(field.updateFn.mock.lastCall?.[0].lighting.sampleFn(0.125, 0.875).board).toEqual(
		visiblePoint.board,
	);
	expect(field.captureFn).toHaveBeenCalledOnce();
	immediate.updateFn(immediate.to);
	immediate.completeFn?.();
	Effect.runSync(owner.setStaticTimeFx(359.9));
	boardWidth = 3584;
	prepareFn();
	expect(field.fogFn.mock.lastCall?.[0]).toMatchObject({
		fieldSize: 33,
		height: 0.7,
	});
	const mistField = field.fogFn.mock.lastCall?.[0].field;
	const mistOffset = (16 * 66 + 16) * 4;
	expect(mistField[mistOffset]).toBeCloseTo(0.65);
	expect(mistField[mistOffset + 1]).toBeCloseTo(0.65 * 0.7);
	// Warm Board RGB cannot recolor the independent blue fog ambient; only its intensity participates.
	expect(mistField[mistOffset + 33 * 4]).toBeCloseTo((0xd9 / 255) ** 2.2 * 0.28 * 0.65);
	expect(mistField[mistOffset + 33 * 4 + 2]).toBeCloseTo((0xec / 255) ** 2.2 * 0.28 * 0.65);
	expect(field.updateFn.mock.lastCall?.[0].lighting.sampleFn(0.1, 0.9)).toEqual(
		readAtmosphereLightingFn(settings, 359.9, {
			x: 0.1,
			y: 0.9,
			aspectRatio: 3584 / 1536,
		}),
	);
	boardWidth = 1536;
	// A different Space can change its profile without a Tick; the old tween loses admission.
	const dimDay = {
		...day,
		maxBrightness: 0.7,
	};
	settings = fixedLightingFn(dimDay);
	Effect.runSync(owner.setTimeFx(0.0375));
	tweens.at(-1)!.updateFn(tweens.at(-1)!.to);
	tweens.at(-1)!.completeFn?.();
	expect(owner.readFn()).toEqual(readAtmosphereLightingFn(settings, 0.0375));
	const fixed = owner.readFn();
	second.updateFn(1200);
	expect(owner.readFn()).toBe(fixed);
	Effect.runSync(owner.setTimeFx(1.0125));
	tweens.at(-1)!.updateFn(tweens.at(-1)!.to);
	tweens.at(-1)!.completeFn?.();
	expect(owner.readFn()).toEqual(fixed);
	prepareFn();
	const fixedGround = field.updateFn.mock.lastCall?.[0].lighting.ground;
	Effect.runSync(owner.refreshFx);
	prepareFn();
	expect(field.updateFn.mock.lastCall?.[0].lighting.ground).toBe(fixedGround);
	// Grading alone must invalidate the spatial LUT even when incident light and its ceiling stay unchanged.
	settings = fixedLightingFn({
		...dimDay,
		saturation: 0,
	});
	Effect.runSync(owner.setTimeFx(1.0125));
	prepareFn();
	expect(field.updateFn.mock.lastCall?.[0].lighting.ground).not.toBe(fixedGround);
	expect(field.updateFn.mock.lastCall?.[0].lighting.sampleFn(0.5, 0.5).saturation).toBe(0);
	// An active command interpolates independently of the fixed target; a new Tick cannot freeze its final partial frame.
	const from = settings;
	settings = fixedLightingFn({
		...dimDay,
		saturation: 2,
		board: {
			color: "#0000FF",
			intensity: 0.2,
		},
	});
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
	Effect.runSync(owner.setTimeFx(1.0125));
	transition = {
		...transition,
		progress: 0.5,
	};
	Effect.runSync(owner.setTimeFx(2.025, 2700));
	const command = tweens.at(-1)!;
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
	Effect.runSync(owner.setTimeFx(2.0625, 100));
	const finish = tweens.at(-1)!;
	finish.updateFn((finish.from + finish.to) / 2);
	Effect.runSync(owner.setTimeFx(2.1, 100));
	expect(finish.stopFn).toHaveBeenCalledOnce();
	const continued = tweens.at(-1)!;
	continued.updateFn(continued.to);
	expect(owner.readFn()).toEqual(readAtmosphereLightingFn(settings, 2.1));
	Effect.runSync(owner.setTimeFx(2.1375, 100));
	expect(owner.readFn()).toEqual(readAtmosphereLightingFn(settings, 2.1));
	// A source-side Sun still moves after the command front has passed the Board center.
	settings = fixedLightingFn({
		...day,
		body: undefined,
	});
	transition = {
		from: bodySweep,
		progress: 0.7,
		sweep: {
			angle: 0,
			softness: 0.3,
			irregularity: 0,
		},
	};
	Effect.runSync(owner.setTimeFx(670));
	tweens.at(-1)!.updateFn(tweens.at(-1)!.to);
	tweens.at(-1)!.completeFn?.();
	prepareFn();
	const beforeRetime = field.updateFn.mock.lastCall?.[0].lighting;
	expect(owner.readFn().bodies).toEqual([]);
	Effect.runSync(owner.setTimeFx(710));
	tweens.at(-1)!.updateFn(tweens.at(-1)!.to);
	tweens.at(-1)!.completeFn?.();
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
				lighting: bodySweep,
				weight: 1,
			},
		],
	});
	transition = {
		blend: paletteFn(),
		progress: 0.1,
		sweep,
	};
	Effect.runSync(owner.setTimeFx(670));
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
	Effect.runSync(owner.setTimeFx(670.0375, 100));
	expect(tweens).toHaveLength(tweenCount + 1);
	tweens.at(-1)!.updateFn(tweens.at(-1)!.to);
	Effect.runSync(owner.setTimeFx(710));
	tweens.at(-1)!.updateFn(tweens.at(-1)!.to);
	tweens.at(-1)!.completeFn?.();
	prepareFn();
	expect(field.updateFn.mock.lastCall?.[0].lighting.bodyKey).not.toEqual(paletteBefore.bodyKey);
	// Retargeting during an unfinished renderer tween retains the actual visible field and coalesces the latest commit.
	transition = {
		...transition!,
		progress: 0.8,
	};
	Effect.runSync(owner.setTimeFx(710.0375, 100));
	const inFlight = tweens.at(-1)!;
	inFlight.updateFn((inFlight.from + inFlight.to) / 2);
	const displayed = owner.readFn();
	const oldTarget = settings;
	settings = fixedLightingFn({
		...day,
		board: {
			color: "#00FF00",
			intensity: 0.4,
		},
	});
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
	Effect.runSync(owner.setTimeFx(710.075, 100));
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
	Effect.runSync(owner.setTimeFx(710.1125, 100));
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
	Effect.runSync(owner.setTimeFx(710.15, 100));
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
	expect(tweens.some(({ durationMs }) => durationMs === 300)).toBe(true);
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

// Protects decorative continuity and clock ownership; GPU pixels are proved separately.
it("keeps shared-period drift through accepted midnight/catch-up and bounds tiny or coalesced assignment handoffs", () => {
	for (const period of [
		0,
		12,
		24,
		48,
		37.5,
	]) {
		const tweens: Array<{
			durationMs: number;
			from: number;
			to: number;
			updateFn: (value: number) => void;
			completeFn?: () => void;
		}> = [];
		const driver: AnimationDriver = {
			closeFx: Effect.void,
			createSpringFx: () => Effect.die("Unexpected spring"),
			startTweenFx: ({ durationMs, from, to, onUpdateFn, onCompleteFn }) =>
				Effect.sync(() => {
					tweens.push({
						durationMs,
						from,
						to,
						updateFn: onUpdateFn,
						completeFn: onCompleteFn,
					});
					return {
						stopFx: Effect.void,
					};
				}),
		};
		const background = {
			visible: true,
			bloom: 1,
			materialUid: "clouds",
			scale: 2,
			illumination: {
				color: "#FFFFFF",
				intensity: 0.5,
			},
			maxBrightness: 1,
			saturation: 1,
		};
		const settings: AtmosphereLightingSchema.Type = {
			...fixedLightingFn({
				background,
				board: {
					color: "#FFFFFF",
					intensity: 0,
				},
				items: {
					color: "#FFFFFF",
					intensity: 0,
				},
				maxBrightness: 1,
				saturation: 1,
				bloom: 0,
			}),
			backgroundPeriod: period,
		};
		const application = {
			stage: new Group(),
			screen: {
				width: 1280,
				height: 720,
			},
			view: {
				x: 0,
				y: 0,
				scale: 1,
			},
			billboardQuaternion: new Quaternion(),
			atmosphereFog: {
				updateFx: () => Effect.void,
				closeFx: Effect.void,
			},
			atmosphereBloom: {
				updateFx: () => Effect.void,
			},
			frames: {
				invalidateFx: Effect.void,
				addBeforeRenderListenerFx: () => Effect.succeed(() => undefined),
			},
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: This deterministic clock proof exercises no GPU; the mocked field only needs layout and invalidation.
		} as unknown as SceneApplication;
		const owner = Effect.runSync(
			createBoardLightingFx({
				time: 1439.9625,
				captureBackgroundFx: (samples) =>
					Effect.succeed([
						{
							background,
							weight: samples.reduce((sum, sample) => sum + sample.weight, 0),
							capture: 0,
							offset: 0,
						},
					]),
				readEnvironmentFn: () => ({
					lighting: settings,
				}),
				application,
				surface: {
					ground: new Mesh(new BufferGeometry(), new MeshBasicNodeMaterial()),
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
				Effect.provideService(MainActorStore, Effect.runSync(createMainActorStoreFx())),
			),
		);
		const initial = owner.readBackgroundFn()[0]!.offset ?? 0;
		const settleFn = () => {
			const tween = tweens.at(-1);
			if (tween) {
				tween.updateFn(tween.to);
				tween.completeFn?.();
			}
		};
		Effect.runSync(owner.setTimeFx(0, 100));
		if (period > 0) {
			const midnight = tweens.at(-1)!;
			expect(midnight.durationMs).toBe(100);
			midnight.updateFn((midnight.from + midnight.to) / 2);
			expect(owner.readBackgroundFn()[0]!.offset).toBeCloseTo(
				(initial + 0.0375 / (period * 60) / 2) % 1,
				10,
			);
		}
		settleFn();
		Effect.runSync(owner.setTimeFx(2.4, 6400));
		settleFn();
		const beforeDay = owner.readBackgroundFn()[0]!.offset ?? 0;
		Effect.runSync(owner.setTimeFx(2.4, 3840000));
		settleFn();
		if (period > 0)
			expect(owner.readBackgroundFn()[0]!.offset).toBeCloseTo(
				(beforeDay + 24 / period) % 1,
				10,
			);
		const count = tweens.length;
		Effect.runSync(owner.setTimeFx(2.4));
		expect(tweens).toHaveLength(count);
		Effect.runSync(owner.setTimeFx(2.4001));
		const jump = tweens.at(-1)!;
		expect(jump.durationMs).toBe(300);
		jump.updateFn((jump.from + jump.to) / 2);
		if (period > 0) {
			expect(owner.readBackgroundFn()).toHaveLength(2);
			expect(owner.readBackgroundFn().map(({ weight }) => weight)).toEqual([
				0.5,
				0.5,
			]);
		}
		const displayed = owner.readBackgroundFn();
		const activeCount = tweens.length;
		Effect.runSync(owner.setTimeFx(1439.9625));
		Effect.runSync(owner.setTimeFx(0, 100));
		expect(owner.readBackgroundFn()).toBe(displayed);
		expect(tweens).toHaveLength(activeCount + 1);
		const replacement = tweens.at(-1)!;
		expect(replacement.durationMs).toBe(300);
		jump.updateFn(jump.to);
		expect(owner.readBackgroundFn()).toBe(displayed);
		replacement.updateFn(replacement.from);
		settleFn();
		expect(tweens).toHaveLength(activeCount + (period > 0 ? 2 : 1));
		settleFn();
		if (period > 0)
			expect(owner.readBackgroundFn()[0]!.offset).toBeCloseTo((24 / period) % 1, 10);
		else expect(owner.readBackgroundFn()[0]!.offset).toBeUndefined();
		const staticCount = tweens.length;
		Effect.runSync(owner.setStaticTimeFx(600));
		expect(tweens).toHaveLength(staticCount);
		expect(owner.readFn()).toEqual(readAtmosphereLightingFn(settings, 600));
		const staticFrame = owner.readBackgroundFn();
		replacement.updateFn(replacement.to);
		replacement.completeFn?.();
		expect(owner.readBackgroundFn()).toBe(staticFrame);
		Effect.runSync(owner.closeFx);
		jump.updateFn(jump.to);
		expect(owner.readBackgroundFn()).toBe(staticFrame);
	}
});
