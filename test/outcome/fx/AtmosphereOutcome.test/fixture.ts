import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";

export const AtmosphereTestUids = {
	room: 501,
	warm: 502,
	cold: 503,
	line: 504,
	warmPhase: 505,
	coldPhase: 506,
	proof: 507,
} as const;
const A = AtmosphereTestUids;
export const spaceIdFn = (
	runtime: Pick<RuntimeSchema.Type, "spaces">,
	spaceUid: IdSchema.Type = A.room,
) => {
	const space = readSpaceInstanceIdFn({
		spaces: runtime.spaces,
		spaceUid,
	});
	if (space === undefined) throw new Error("Expected an initialized global Board");
	return space;
};
export const selectionFn = (atmosphereUid: IdSchema.Type, duration = 1): OutcomeSchema.Type => ({
	type: "atmosphere",
	atmosphereUid,
	duration,
});
export const tableFn = (outcome: readonly OutcomeSchema.Type[]) =>
	OutcomePlanSchema.parse({
		type: "roll-set",
		sets: [
			{
				type: "roll",
				weight: 1,
				roll: [
					{
						chance: 1,
						outcome,
					},
				],
			},
		],
	});
export const configFn = () => {
	const base = createJobTestConfig();
	const line = {
		uid: A.line,
		title: "Change Atmosphere",
		input: [],
		outcome: tableFn([
			selectionFn(A.warm, 2),
		]),
	};
	return GameConfigSchema.parse({
		...base,
		start: {
			...base.start,
			initialSpaceUids: [
				U.home,
				A.room,
			],
		},
		atmospheres: [
			...base.atmospheres,
			...[
				{
					uid: A.warm,
					title: "warm",
					phaseUid: A.warmPhase,
					color: "#ff0000",
				},
				{
					uid: A.cold,
					title: "cold",
					phaseUid: A.coldPhase,
					color: "#0000ff",
				},
			].map(({ uid, title, phaseUid, color }) => ({
				uid,
				title,
				lighting: {
					shadowCapacity: 1,
					phases: [
						{
							uid: phaseUid,
							title: "All day",
							time: 0,
							blend: {
								duration: 0,
							},
							frame: {
								maxBrightness: 0.9,
								bloom: 0.015,
								saturation: 1,
								body: {
									strength: 0.28,
								},
								board: {
									color,
									intensity: 0.5,
								},
								items: {
									color,
									intensity: 0.5,
								},
							},
						},
					],
				},
			})),
		],
		spaces: [
			{
				uid: U.home,
				title: "Lobby",
				width: 5,
				height: 2,
				atmosphereUid: U.atmosphere,
				board: [
					{
						itemUid: U.forge,
						x: 0,
						y: 0,
					},
					{
						itemUid: U.forge,
						x: 1,
						y: 0,
					},
				],
			},
			{
				uid: A.room,
				title: "Lab",
				width: 5,
				height: 2,
				atmosphereUid: U.atmosphere,
				board: [
					{
						itemUid: U.tool,
						x: 0,
						y: 0,
					},
				],
			},
		],
		items: {
			...base.items,
			[U.forge]: {
				...base.items[U.forge],

				production: undefined,
			},
			[U.tool]: {
				...base.items[U.tool],

				production: {
					lines: [
						{
							...line,
							uid: A.line,
							runtimeMs: 0,
							ui: "default",
						},
					],
				},
			},
		},
	});
};

/** Actual Outcome orchestration with distinct condition and placement origins. */
export const settleFx = (
	outcomes: readonly OutcomeSchema.Type[],
	space?: RuntimeIdSchema.Type,
	placementSpace?: RuntimeIdSchema.Type,
	ownerItemId?: RuntimeIdSchema.Type,
) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const origin = {
				space: space ?? spaceIdFn(runtime),
				position: {
					x: 0,
					y: 0,
				},
			};
			const resolved = yield* resolveOutcomeTableFx({
				definitions: {
					uid: A.proof,
					conditions: [],
				},
				origin,
				placementOrigin: {
					...origin,
					space: placementSpace ?? origin.space,
				},
				ownerItemId,
				outcome: tableFn(outcomes),
			});
			const applied = yield* applyOutcomeTableFx({
				runtime,
				outcome: resolved,
			});
			return [
				applied,
				applied.type === "block" ? runtime : applied.runtime,
			] as const;
		}),
	);
