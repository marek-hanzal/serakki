import { Effect } from "effect";
import { expect, it } from "vitest";
import { readSpaceAtmosphereFn } from "~/atmosphere/fn/readSpaceAtmosphereFn";
import { advanceAtmosphereTransitionsFn } from "~/atmosphere/fn/advanceAtmosphereTransitionsFn";
import { transitionAtmosphereRuntimeFx } from "~/atmosphere/fx/transitionAtmosphereRuntimeFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import { QueryTestUids } from "~test/item-query/fx/queryFx.snapshot.test/fixture";
import {
	evaluateFx,
	logicConfig,
	origin,
	snapshot,
	ConditionRuntimeIds,
} from "./evaluateConditionFx.test/fixture";

const Uids = {
	outdoor: 302,
	night: 1401,
	noon: 1402,
	evening: 1403,
	observer: 103,
	phase: 2001,
	only: 2002,
	missingAtmosphere: 303,
	missingSpace: 204,
	invalidPhase: 0,
	inventory: 3001,
} as const;

type PhaseRule = Extract<
	RuleSchema.Type,
	{
		type: "atmosphere-phase";
	}
>;
const dark = logicConfig.atmospheres[0]!;
const appearance = dark.lighting.phases[0]!.frame;
const timeline = {
	uid: Uids.outdoor,
	title: "Outdoors",
	lighting: {
		shadowCapacity: 1,
		phases: [
			{
				uid: Uids.night,
				title: "Night",
				time: 0.1,
				blend: {
					duration: 30.2,
				},
				frame: appearance,
			},
			{
				uid: Uids.noon,
				title: "Noon",
				time: 720,
				blend: {
					duration: 30,
				},
				frame: appearance,
			},
			{
				uid: Uids.evening,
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
		space.uid === QueryTestUids.home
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
				uid: Uids.observer,
				conditions: [
					{
						uid: Uids.phase,
						title: "Phase",
						root: rule,
					},
				],
			},
			conditionUid: Uids.phase,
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
	phaseUid: Uids.noon,
	not: false,
} satisfies PhaseRule;

it("matches the last reached phase through daily blends, fractional midnight boundaries and instant cuts", () => {
	const samples = [
		{
			time: 1409.8999,
			expected: Uids.evening,
		},
		{
			time: 1409.9,
			expected: Uids.evening,
		},
		{
			time: 0,
			expected: Uids.evening,
		},
		{
			time: 0.1,
			expected: Uids.night,
		},
		{
			time: 689.9999,
			expected: Uids.night,
		},
		{
			time: 690,
			expected: Uids.night,
		},
		{
			time: 719.9999,
			expected: Uids.night,
		},
		{
			time: 720,
			expected: Uids.noon,
		},
		{
			time: 1080,
			expected: Uids.evening,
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
			const inventory = Uids.inventory;
			const room = {
				...origin,
				space: inventory,
			};
			const world = {
				...snapshot,
				time: 690,
				spaces: [
					...snapshot.spaces,
					{
						id: inventory,
						ownerId: ConditionRuntimeIds.top,
						creatingDef: QueryTestUids.home,
						activeDef: QueryTestUids.home,
					},
				],
				atmosphereBySpace: {
					[inventory]: {
						atmosphereUid: dark.uid,
					},
				},
			};
			const target = {
				...outdoor,
				phaseUid: Uids.night,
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
					spaceUid: QueryTestUids.home,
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
						transition.spaces,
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
							phaseUid: Uids.noon,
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
						phaseUid: Uids.noon,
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
			const otherRooms = world.spaces.filter(({ id }) => id !== home);
			expect(
				(yield* observeFx(global, {
					...world,
					spaces: otherRooms,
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
					uid: Uids.observer,
					conditions: [
						{
							uid: Uids.only,
							title: "Only",
							root: rule,
						},
					],
				},
				conditionUid: Uids.only,
				origin,
			},
			emptyConfig,
			Effect.succeed(snapshot),
		);
	expect(Effect.runSync(evaluateEmptyFx(only)).active).toBe(true);
	for (const phaseUid of [
		Uids.noon,
		Uids.invalidPhase,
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
					atmosphereUid: Uids.missingAtmosphere,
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
						spaceUid: Uids.missingSpace,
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
			spaceUid: QueryTestUids.home,
		},
	} satisfies PhaseRule;
	const otherRooms = snapshot.spaces.filter(({ id }) => id !== origin.space);
	const uninitialized = {
		...snapshot,
		spaces: otherRooms,
	};
	expect(Effect.runSync(observeFx(global, uninitialized)).active).toBe(false);
	expect(uninitialized.spaces).toEqual(otherRooms);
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
