import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";
import {
	createRootSource,
	createSimpleItem,
	createLine,
	ValidationTestUids,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { compileGameSourceFx } from "~studio/game-config-compiler/fx/compileGameSourceFx";
import { assertGameConfigValidFx } from "~studio/game-config-compiler/fx/assertGameConfigValidFx";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";

export const LineRuntimeAdmissionTestUids = {
	owner: 11,
	water: 12,
	modifier: 13,
	line: 101,
	phase: 111,
	unblocked: 1101,
	unblockedRules: 1102,
	blocked: 1103,
	blockedRules: 1104,
} as const;
const U = LineRuntimeAdmissionTestUids;

/** Compile the real start boundary before proving blocked work preserves accepted material. */
export const createLineRuntimeAdmissionConfigFx = Effect.fn("createLineRuntimeAdmissionConfigFx")(
	function* () {
		const owner = ItemSchema.parse({
			...createSimpleItem({
				uid: U.owner,
				title: "owner",
			}),

			production: {
				lines: [
					{
						...createLine({
							uid: U.line,
						}),
						input: [
							{
								type: "materials",
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: U.water,
									},
								},
								quantity: 1,
							},
						],
						uid: U.line,
						runWhile: U.unblocked,
						runtimeMs: 1000,
						ui: "default",
					},
				],
			},
			conditions: [
				...timeConditions({
					daytime: 1001,
					daytimeRuleSet: 1002,
					nighttime: 1003,
					nighttimeRuleSet: 1004,
				}).conditions,
				{
					uid: U.unblocked,
					title: "No nearby blocker",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: U.unblockedRules,
						title: "No nearby blocker",
						not: false,
						children: [
							{
								type: "range",
								max: 0,
								not: false,
								hint: "Remove the blocker.",
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: U.modifier,
									},
								},
							},
						],
					},
				},
				{
					uid: U.blocked,
					title: "Blocker nearby",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: U.blockedRules,
						title: "Blocker nearby",
						children: [
							{
								type: "range",
								min: 1,
								not: false,
								hint: "Remove the blocker.",
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: U.modifier,
									},
								},
							},
						],
						not: false,
					},
				},
			],
		});
		const modifier = ItemSchema.parse({
			...createSimpleItem({
				uid: U.modifier,
				title: "modifier",
			}),
			...timeConditions({
				daytime: 1011,
				daytimeRuleSet: 1012,
				nighttime: 1013,
				nighttimeRuleSet: 1014,
			}),
			interval: [
				{
					uid: U.phase,
					intervalMs: 200,
					...{
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "remove",
											},
										],
									},
								],
							},
						],
					},
				},
			],
		});
		const source = createRootSource({
			items: {
				[U.owner]: owner,
				[U.modifier]: modifier,
				[U.water]: createSimpleItem({
					uid: U.water,
					title: "water",
				}),
			},
			spaces: [
				{
					atmosphereUid: ValidationTestUids.defaultAtmosphere,
					mask: [],
					uid: ValidationTestUids.initialSpace,
					title: "Initial",
					width: 3,
					height: 3,
					board: [
						{
							itemUid: owner.uid,
							x: 0,
							y: 0,
						},
					],
				},
			],
		});
		const compiled = yield* compileGameSourceFx(source);
		return yield* assertGameConfigValidFx(compiled);
	},
);
