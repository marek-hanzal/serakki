import { Effect } from "effect";
import { expect, it } from "vitest";
import { readSpaceAtmosphereFn } from "~/atmosphere/fn/readSpaceAtmosphereFn";
import { advanceAtmosphereTransitionsFn } from "~/atmosphere/fn/advanceAtmosphereTransitionsFn";
import { transitionAtmosphereRuntimeFx } from "~/atmosphere/fx/transitionAtmosphereRuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { evaluateFx, logicConfig, origin, snapshot } from "./evaluateConditionFx.test/fixture";

type PhaseRule = Extract<
	RuleSchema.Type,
	{
		type: "atmosphere-phase";
	}
>;
const dark = logicConfig.atmospheres[0]!;
const appearance = dark.lighting.phases[0]!.frame;
const timeline = {
	uid: "outdoor",
	title: "Outdoors",
	lighting: {
		shadowCapacity: 1,
		phases: [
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
	rule: PhaseRule,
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
						uid: "phase",
						title: "Phase",
						root: rule,
					},
				],
			},
			conditionUid: "phase",
			origin: location,
			contextRuntime,
		},
		config,
		Effect.succeed(world),
	);

const outdoor = {
	type: "atmosphere-phase",
	space: {
		type: "origin",
	},
	atmosphereUid: timeline.uid,
	phaseUid: "noon",
	not: false,
} satisfies PhaseRule;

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
		const active = timeline.lighting.phases.filter(
			({ uid }) =>
				Effect.runSync(
					observeFx(
						{
							...outdoor,
							phaseUid: uid,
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

it("observes the target immediately through handoffs and daily blends, with exact instance and pinned context", () => {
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
				time: 690,
				spaceUidByInstance: {
					...snapshot.spaceUidByInstance,
					[inventory]: "home",
				},
				atmosphereBySpace: {
					[inventory]: {
						atmosphereUid: dark.uid,
					},
				},
			};
			const target = {
				...outdoor,
				phaseUid: "night",
			};
			const source = {
				...outdoor,
				atmosphereUid: dark.uid,
				phaseUid: dark.lighting.phases[0]!.uid,
			};
			const global = {
				...target,
				space: {
					type: "space",
					spaceUid: "home",
				},
			} satisfies PhaseRule;
			for (const phaseUid of [
				source.phaseUid,
				undefined,
			])
				expect(
					(yield* observeFx(
						{
							...source,
							phaseUid,
						},
						world,
						room,
					)).active,
				).toBe(true);
			expect((yield* observeFx(target, world, room)).active).toBe(false);
			const transition = yield* transitionAtmosphereRuntimeFx({
				runtime: world,
				command: {
					space: inventory,
					atmosphereUid: timeline.uid,
					duration: 2,
				},
			}).pipe(Effect.provideService(GameConfigFx, config));
			for (const elapsed of [
				0,
				1,
				2,
			]) {
				const observed = {
					...transition,
					atmosphereBySpace: advanceAtmosphereTransitionsFn(
						transition.atmosphereBySpace,
						elapsed,
						transition.spaceUidByInstance,
					),
				};
				for (const phaseUid of [
					target.phaseUid,
					undefined,
				])
					expect(
						(yield* observeFx(
							{
								...target,
								phaseUid,
							},
							observed,
							room,
						)).active,
					).toBe(true);
				for (const phaseUid of [
					source.phaseUid,
					undefined,
				])
					expect(
						(yield* observeFx(
							{
								...source,
								phaseUid,
							},
							observed,
							room,
						)).active,
					).toBe(false);
				expect(
					(yield* observeFx(
						{
							...target,
							phaseUid: "noon",
						},
						observed,
						room,
					)).active,
				).toBe(false);
				expect((yield* observeFx(global, observed)).active).toBe(true);
				expect(
					readSpaceAtmosphereFn({
						config,
						runtime: observed,
						space: inventory,
					}).transition?.progress,
				).toBe(elapsed < 2 ? elapsed / 2 : undefined);
			}
			// Prepared observations retain their original environment; a subsequent operation sees the target.
			expect((yield* observeFx(source, transition, room, world)).active).toBe(true);
			expect((yield* observeFx(target, transition, room, world)).active).toBe(false);
			expect((yield* observeFx(target, world, room, transition)).active).toBe(true);
			expect(
				(yield* observeFx(
					target,
					{
						...transition,
						time: 720,
					},
					room,
					transition,
				)).active,
			).toBe(false);
			expect(
				(yield* observeFx(
					{
						...target,
						phaseUid: "noon",
					},
					{
						...transition,
						time: 720,
					},
					room,
					transition,
				)).active,
			).toBe(true);
			expect(transition.atmosphereBySpace?.[inventory]?.transition?.elapsed).toBe(0);
			expect(world.atmosphereBySpace[inventory]?.atmosphereUid).toBe(dark.uid);
			const { [home]: _home, ...otherRooms } = world.spaceUidByInstance;
			expect(
				(yield* observeFx(global, {
					...world,
					spaceUidByInstance: otherRooms,
				})).active,
			).toBe(false);
		}),
	);
});

// Atmosphere-only gates must unlock without a timeline while preserving definition/context
// admission; otherwise seasonal Conditions either never run or accept broken references.
it("observes Atmosphere identity without a phase or timeline, preserving admission and NOT", () => {
	const { phaseUid: _phase, ...only } = outdoor;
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
							phases: [],
						},
					}
				: entry,
		),
	};
	const evaluateEmptyFx = (rule: PhaseRule) =>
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
	for (const phaseUid of [
		"noon",
		"",
	]) {
		expect(
			Effect.runSync(
				evaluateEmptyFx({
					...only,
					phaseUid,
				}).pipe(Effect.flip),
			),
		).toMatchObject({
			reason: "missing-atmosphere-phase",
			phaseUid,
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
	} satisfies PhaseRule;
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
	expect(Effect.runSync(observeFx(only, snapshot, origin, handoff)).active).toBe(true);
	expect(Effect.runSync(observeFx(only, handoff, origin, snapshot)).active).toBe(true);
});
