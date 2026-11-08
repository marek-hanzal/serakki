import { Effect } from "effect";
import { expect, it } from "vitest";
import { advanceAtmosphereTransitionsFn } from "~/atmosphere/fn/advanceAtmosphereTransitionsFn";
import { transitionAtmosphereRuntimeFx } from "~/atmosphere/fx/transitionAtmosphereRuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { evaluateFx, logicConfig, origin, snapshot } from "./evaluateConditionFx.test/fixture";

type PointRule = Extract<
	RuleSchema.Type,
	{
		type: "atmosphere-point";
	}
>;
const dark = logicConfig.atmospheres[0]!;
const appearance = dark.lighting.frames[0]!.frame;
const timeline = {
	uid: "outdoor",
	title: "Outdoors",
	lighting: {
		shadowCapacity: 1,
		frames: [
			{
				uid: "night",
				title: "Night",
				time: 0.1,
				blend: {
					duration: 30.2,
				},
				frame: appearance,
			},
			{
				uid: "noon",
				title: "Noon",
				time: 720,
				blend: {
					duration: 30,
				},
				frame: appearance,
			},
			{
				uid: "evening",
				title: "Evening",
				time: 1080,
				blend: {
					duration: 0,
				},
				frame: appearance,
			},
		],
	},
};

const config = {
	...logicConfig,
	atmospheres: [
		dark,
		timeline,
	],
	spaces: logicConfig.spaces.map((space) =>
		space.uid === "home"
			? {
					...space,
					atmosphereUid: timeline.uid,
				}
			: space,
	),
};

const observeFx = (
	rule: PointRule,
	world: RuntimeSchema.Type,
	location?: typeof origin,
	contextRuntime?: RuntimeSchema.Type,
) =>
	evaluateFx(
		{
			definitions: {
				uid: "observer",
				conditions: [
					{
						uid: "point",
						title: "Point",
						root: rule,
					},
				],
			},
			conditionUid: "point",
			origin: location,
			contextRuntime,
		},
		config,
		Effect.succeed(world),
	);

const outdoor = {
	type: "atmosphere-point",
	space: {
		type: "origin",
	},
	atmosphereUid: timeline.uid,
	pointUid: "noon",
	not: false,
} satisfies PointRule;

it("matches the last reached phase through daily blends, fractional midnight boundaries and instant cuts", () => {
	const samples = [
		{
			time: 1409.8999,
			expected: "evening",
		},
		{
			time: 1409.9,
			expected: "evening",
		},
		{
			time: 0,
			expected: "evening",
		},
		{
			time: 0.1,
			expected: "night",
		},
		{
			time: 689.9999,
			expected: "night",
		},
		{
			time: 690,
			expected: "night",
		},
		{
			time: 719.9999,
			expected: "night",
		},
		{
			time: 720,
			expected: "noon",
		},
		{
			time: 1080,
			expected: "evening",
		},
	];
	for (const { time, expected } of samples) {
		const active = timeline.lighting.frames.filter(
			({ uid }) =>
				Effect.runSync(
					observeFx(
						{
							...outdoor,
							pointUid: uid,
						},
						{
							...snapshot,
							time,
						},
						origin,
					),
				).active,
		);
		expect(
			active.map(({ uid }) => uid),
			`At ${time}`,
		).toEqual(
			expected === undefined
				? []
				: [
						expected,
					],
		);
	}
});

it("observes the exact Space instance, keeps a handoff inactive, and samples the pinned clock", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const home = origin.space;
			const inventory = readSpaceInstanceIdFn({
				spaceUid: "home",
				ownerItemId: "owner",
			});
			const room = {
				...origin,
				space: inventory,
			};
			const world = {
				...snapshot,
				time: 720,
				spaceUidByInstance: {
					...snapshot.spaceUidByInstance,
					[inventory]: "home",
				},
			};
			const global = {
				...outdoor,
				space: {
					type: "space",
					spaceUid: "home",
				},
			} satisfies PointRule;
			const target = {
				...outdoor,
				atmosphereUid: dark.uid,
				pointUid: dark.lighting.frames[0]!.uid,
			};
			expect((yield* observeFx(global, world)).active).toBe(true);
			expect((yield* observeFx(outdoor, world, room)).active).toBe(true);

			const transition = yield* transitionAtmosphereRuntimeFx({
				runtime: world,
				command: {
					space: inventory,
					atmosphereUid: dark.uid,
					duration: 2,
				},
			}).pipe(Effect.provideService(GameConfigFx, config));
			expect((yield* observeFx(outdoor, transition, room)).active).toBe(false);
			expect((yield* observeFx(target, transition, room)).active).toBe(false);
			expect(
				(yield* observeFx(
					{
						...target,
						pointUid: undefined,
					},
					transition,
					room,
				)).active,
			).toBe(false);
			expect((yield* observeFx(global, transition)).active).toBe(true);
			const settled = {
				...transition,
				atmosphereBySpace: advanceAtmosphereTransitionsFn(transition.atmosphereBySpace, 2),
			};
			expect((yield* observeFx(target, settled, room)).active).toBe(true);
			expect((yield* observeFx(outdoor, world, room, settled)).active).toBe(false);
			expect(
				(yield* observeFx(global, world, undefined, {
					...settled,
					time: 0,
				})).active,
			).toBe(true);

			const { [home]: _home, ...otherRooms } = world.spaceUidByInstance;
			const uninitialized = {
				...world,
				spaceUidByInstance: otherRooms,
			};
			expect((yield* observeFx(global, uninitialized)).active).toBe(false);
		}),
	);
});

// Atmosphere-only gates must unlock without a timeline while preserving definition/context
// admission; otherwise seasonal Conditions either never run or accept broken references.
it("observes Atmosphere identity without a point or timeline, preserving admission and NOT", () => {
	const { pointUid: _point, ...only } = outdoor;
	for (const time of [
		0,
		690,
		720,
	]) {
		expect(
			Effect.runSync(
				observeFx(
					only,
					{
						...snapshot,
						time,
					},
					origin,
				),
			).active,
		).toBe(true);
		expect(
			Effect.runSync(
				observeFx(
					{
						...only,
						not: true,
					},
					{
						...snapshot,
						time,
					},
					origin,
				),
			).active,
		).toBe(false);
	}
	const emptyConfig = {
		...config,
		atmospheres: config.atmospheres.map((entry) =>
			entry.uid === timeline.uid
				? {
						...entry,
						lighting: {
							...entry.lighting,
							frames: [],
						},
					}
				: entry,
		),
	};
	const evaluateEmptyFx = (rule: PointRule) =>
		evaluateFx(
			{
				definitions: {
					uid: "observer",
					conditions: [
						{
							uid: "only",
							title: "Only",
							root: rule,
						},
					],
				},
				conditionUid: "only",
				origin,
			},
			emptyConfig,
			Effect.succeed(snapshot),
		);
	expect(Effect.runSync(evaluateEmptyFx(only)).active).toBe(true);
	for (const pointUid of [
		"noon",
		"",
	]) {
		expect(
			Effect.runSync(
				evaluateEmptyFx({
					...only,
					pointUid,
				}).pipe(Effect.flip),
			),
		).toMatchObject({
			reason: "missing-atmosphere-point",
			pointUid,
		});
	}
	expect(
		Effect.runSync(
			observeFx(
				{
					...only,
					atmosphereUid: dark.uid,
				},
				snapshot,
				origin,
			),
		).active,
	).toBe(false);
	expect(
		Effect.runSync(
			observeFx(
				{
					...only,
					atmosphereUid: "missing",
				},
				snapshot,
				origin,
			).pipe(Effect.flip),
		),
	).toMatchObject({
		reason: "missing-atmosphere",
	});
	expect(
		Effect.runSync(
			observeFx(
				{
					...only,
					space: {
						type: "space",
						spaceUid: "missing",
					},
				},
				snapshot,
			).pipe(Effect.flip),
		),
	).toMatchObject({
		reason: "missing-space",
	});
	const global = {
		...only,
		space: {
			type: "space",
			spaceUid: "home",
		},
	} satisfies PointRule;
	const { [origin.space]: _home, ...otherRooms } = snapshot.spaceUidByInstance;
	const uninitialized = {
		...snapshot,
		spaceUidByInstance: otherRooms,
	};
	expect(Effect.runSync(observeFx(global, uninitialized)).active).toBe(false);
	expect(uninitialized.spaceUidByInstance).toEqual(otherRooms);
	const handoff = {
		...snapshot,
		atmosphereBySpace: {
			[origin.space]: {
				atmosphereUid: timeline.uid,
				transition: {
					fromAtmosphereUid: dark.uid,
					duration: 2,
					elapsed: 1,
				},
			},
		},
	};
	expect(Effect.runSync(observeFx(only, snapshot, origin, handoff)).active).toBe(false);
	expect(Effect.runSync(observeFx(only, handoff, origin, snapshot)).active).toBe(true);
});
