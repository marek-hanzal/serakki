import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { SpaceExecutionIdentity } from "~/space/type/SpaceExecutionIdentity";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";

export const home = readSpaceInstanceIdFn({
	spaceUid: "home",
});
export const room = readSpaceInstanceIdFn({
	spaceUid: "room",
});
export const selectionFn = (atmosphereUid: string): OutcomeSchema.Type => ({
	type: "atmosphere",
	atmosphereUid,
	...constantOutcomeConditions,
});
export const tableFn = (outcome: readonly OutcomeSchema.Type[]) =>
	OutcomeTableSchema.parse({
		type: "roll-set",
		sets: [
			{
				type: "roll",
				weight: 1,
				...constantOutcomeConditions,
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
		uid: "switch",
		title: "Change Atmosphere",
		input: [],
		...constantLineConditions,
		outcome: tableFn([
			selectionFn("warm"),
		]),
	};
	return GameConfigSchema.parse({
		...base,
		start: {
			...base.start,
			initialSpaceUids: [
				"home",
				"room",
			],
		},
		atmospheres: [
			...base.atmospheres,
			...[
				"warm",
				"cold",
			].map((uid) => ({
				uid,
				title: uid,
				lighting: {
					type: "fixed",
					shadowCapacity: 1,
					frame: {
						...DefaultAtmosphereLighting.day,
						board: {
							color: uid === "warm" ? "#ff0000" : "#0000ff",
							intensity: 0.5,
						},
						items: {
							color: uid === "warm" ? "#ff0000" : "#0000ff",
							intensity: 0.5,
						},
					},
				},
			})),
		],
		spaces: [
			{
				uid: "home",
				title: "Lobby",
				width: 5,
				height: 2,
				atmosphereUid: "atmosphere:default",
				board: [
					{
						itemUid: "forge",
						x: 0,
						y: 0,
					},
					{
						itemUid: "forge",
						x: 1,
						y: 0,
					},
				],
			},
			{
				uid: "room",
				title: "Lab",
				width: 5,
				height: 2,
				atmosphereUid: "atmosphere:default",
				board: [
					{
						itemUid: "tool",
						x: 0,
						y: 0,
					},
				],
			},
		],
		items: {
			...base.items,
			forge: {
				...base.items.forge,
				lines: [],
				production: undefined,
			},
			tool: {
				...base.items.tool,
				lines: [
					line,
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "switch",
							lineUid: line.uid,
							runtimeMs: 0,
							default: true,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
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
	space = room,
	placementSpace = space,
	spaceExecution?: SpaceExecutionIdentity,
	ownerItemId?: string,
) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const origin = {
				scope: "board" as const,
				space,
				position: {
					x: 0,
					y: 0,
				},
			};
			const resolved = yield* resolveOutcomeTableFx({
				definitions: {
					uid: "proof",
					...constantConditions,
				},
				origin,
				placementOrigin: {
					...origin,
					space: placementSpace,
				},
				spaceExecution,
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
