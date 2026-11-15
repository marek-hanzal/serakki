import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import {
	createInteractionTestConfig,
	exactDropCommandFn,
	guaranteedInteractionOutput,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";

const L = {
	removeTarget: 601,
	replaceTarget: 602,
	pinnedOrigin: 603,
	originCondition: 701,
	originGroup: 702,
} as const;
const runInteractionFx = (
	binding: createInteractionTestConfig.Binding,
	config = createInteractionTestConfig({
		board: {
			width: 9,
			height: 3,
		},
		rule: binding.rule,
	}),
) =>
	Effect.gen(function* () {
		const source = yield* spawnItemFx({
			itemUid: U.source,
			spaceUid: U.home,
			position: {
				x: 0,
				y: 0,
			},
		});
		const target = yield* spawnItemFx({
			itemUid: U.target,
			spaceUid: U.home,
			position: {
				x: 7,
				y: 1,
			},
		});
		const result = yield* dropItemFx(exactDropCommandFn(source, target));
		expect(result.kind).toBe("interaction");
		return {
			runtime: yield* readRuntimeFx(),
			source,
			target,
		};
	}).pipe(
		useGameFx({
			config,
		}),
	);

describe("Apply/Receive origins", () => {
	it("emits around the occupied receiver before removing it and returns the same tool beside its captured cell", () => {
		const {
			runtime,
			source: originalSource,
			target: originalTarget,
		} = Effect.runSync(
			runInteractionFx({
				rule: {
					uid: L.removeTarget,
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: U.target,
					},
					dragged: InteractionBranchSchema.parse({
						type: "roll-set",
						sets: guaranteedInteractionOutput({
							quantity: 3,
						}).sets.map((set) => ({
							...set,
							roll: [
								...readOutcomeRollsFn(set),
								{
									chance: 1 as const,
									outcome: [
										{
											type: "item",
											subject: "self",
											placement: "drop",
										},
									],
								},
							],
						})),
					}),
					receiver: {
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
			}),
		);
		const output = runtime.items.filter((item) => item.item.uid === U.output);
		expect(output).toHaveLength(3);
		expect(
			output.some((item) => item.location.position.x === 7 && item.location.position.y === 1),
		).toBe(false);
		for (const item of output) {
			expect(
				Math.abs(item.location.position.x - 7) + Math.abs(item.location.position.y - 1),
			).toBeLessThanOrEqual(1);
		}
		expect(runtime.items.find((item) => item.id === originalTarget.id)).toBeUndefined();
		const tool = runtime.items.find((item) => item.id === originalSource.id);
		expect(tool?.item.uid).toBe(U.source);
		if (tool === undefined) throw new Error("Expected the surviving tool.");
		expect(
			Math.abs(tool.location.position.x - 7) + Math.abs(tool.location.position.y - 1),
		).toBe(1);
	});

	it("emits beside a replaced receiver even after the dragged source is consumed", () => {
		const {
			runtime,
			source: originalSource,
			target: originalTarget,
		} = Effect.runSync(
			runInteractionFx({
				rule: {
					uid: L.replaceTarget,
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: U.target,
					},
					dragged: {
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
					receiver: InteractionBranchSchema.parse({
						type: "roll-set",
						sets: guaranteedInteractionOutput().sets.map((set) => ({
							...set,
							roll: [
								{
									chance: 1 as const,
									outcome: [
										{
											type: "replace",
											itemUid: U.result,
										},
									],
								},
								...readOutcomeRollsFn(set),
							],
						})),
					}),
				},
			}),
		);
		expect(runtime.items.find((item) => item.id === originalSource.id)).toBeUndefined();
		expect(runtime.items.find((item) => item.item.uid === U.result)).toMatchObject({
			item: {
				uid: U.result,
			},
			location: originalTarget.location,
		});
		const output = runtime.items.find((item) => item.item.uid === U.output);
		if (output === undefined) throw new Error("Expected Board output.");
		expect(
			Math.abs(output.location.position.x - 7) + Math.abs(output.location.position.y - 1),
		).toBe(1);
	});

	it("evaluates dragged set and result gates at its own pinned origin after target removal", () => {
		const outcome = guaranteedInteractionOutput();
		outcome.sets[0].available = L.originCondition;
		const leaf = readOutcomeRollsFn(outcome.sets[0])[0].outcome[0];
		Object.assign(leaf, {
			available: L.originCondition,
		});
		const rule = {
			rule: {
				uid: L.pinnedOrigin,
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: U.target,
				},
				dragged: InteractionBranchSchema.parse({
					type: "roll-set",
					sets: outcome.sets.map((set) => ({
						...set,
						roll: [
							...readOutcomeRollsFn(set),
							{
								chance: 1 as const,
								outcome: [
									{
										type: "item",
										subject: "self",
										placement: "drop",
									},
								],
							},
						],
					})),
				}),
				receiver: {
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
		} satisfies createInteractionTestConfig.Binding;
		const config = createInteractionTestConfig({
			board: {
				width: 9,
				height: 3,
			},
			...rule,
		});

		config.items[U.source].conditions.push({
			uid: L.originCondition,
			title: "Receiver at the captured origin",
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: L.originGroup,
				title: "Receiver at the captured origin",
				children: [
					{
						type: "range",
						min: 1,
						query: {
							distance: "self",
							selector: {
								type: "item",
								itemUid: U.source,
							},
						},
						not: false,
					},
				],
				not: false,
			},
		});
		const { runtime, target: originalTarget } = Effect.runSync(runInteractionFx(rule, config));
		expect(runtime.items.find((item) => item.id === originalTarget.id)).toBeUndefined();
		expect(runtime.items.filter((item) => item.item.uid === U.output)).toHaveLength(1);
	});
});
