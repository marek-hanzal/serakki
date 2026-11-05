import { readOutcomeConditionsFn } from "~/outcome/fn/readOutcomeConditionsFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import {
	createInteractionTestConfig,
	guaranteedInteractionOutput,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";

const targetLocation = {
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x: 7,
		y: 1,
	},
};
const runInteractionFx = (
	binding: createInteractionTestConfig.Binding,
	config = createInteractionTestConfig({
		board: {
			width: 9,
			height: 3,
		},
		rule: binding.rule,
		lines: binding.lines,
	}),
) =>
	Effect.gen(function* () {
		const source = yield* spawnItemFx({
			id: "tool",
			itemUid: "source",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
		});
		const target = yield* spawnItemFx({
			id: "receiver",
			itemUid: "target",
			location: targetLocation,
		});
		yield* applyReceiveItemsFx({
			sourceItemId: source.id,
			sourceRevision: source.revision,
			targetItemId: target.id,
			targetRevision: target.revision,
		});
		return yield* readRuntimeFx();
	}).pipe(
		useGameFx({
			config,
		}),
	);

describe("interaction interaction origin", () => {
	it("emits around the occupied receiver before removing it and returns the same tool beside its captured cell", () => {
		const runtime = Effect.runSync(
			runInteractionFx({
				rule: {
					uid: "interaction:699d61617eb609a046e2ddf5",
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: "target",
					},
					dragged: [
						{
							lineUid: "interaction-line:699d61617eb609a046e2ddf5:dragged",
							weight: 1,
						},
					],
					receiver: [
						{
							lineUid: "interaction-line:699d61617eb609a046e2ddf5:target",
							weight: 1,
						},
					],
				},
				lines: [
					{
						uid: "interaction-line:699d61617eb609a046e2ddf5:dragged",
						title: "dragged Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: OutcomeTableSchema.parse({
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
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
								],
							})),
						}),
					},
					{
						uid: "interaction-line:699d61617eb609a046e2ddf5:target",
						title: "target Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "remove",
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
						},
					},
				],
			}),
		);
		const output = runtime.items.filter((item) => item.item.uid === "output");
		expect(output).toHaveLength(3);
		expect(
			output.some(
				(item) =>
					item.location.scope === "board" &&
					item.location.position.x === 7 &&
					item.location.position.y === 1,
			),
		).toBe(false);
		for (const item of output) {
			expect(item.location.scope).toBe("board");
			if (item.location.scope !== "board") throw new Error("Expected Board output.");
			expect(
				Math.abs(item.location.position.x - 7) + Math.abs(item.location.position.y - 1),
			).toBeLessThanOrEqual(1);
		}
		expect(runtime.items.find((item) => item.id === "receiver")).toBeUndefined();
		const tool = runtime.items.find((item) => item.id === "tool");
		expect(tool?.item.uid).toBe("source");
		if (tool?.location.scope !== "board") throw new Error("Expected the surviving tool.");
		expect(
			Math.abs(tool.location.position.x - 7) + Math.abs(tool.location.position.y - 1),
		).toBe(1);
	});

	it("emits beside a replaced receiver even after the dragged source is consumed", () => {
		const runtime = Effect.runSync(
			runInteractionFx({
				rule: {
					uid: "interaction:5ec78399d07dbea380a721ae",
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: "target",
					},
					dragged: [
						{
							lineUid: "interaction-line:5ec78399d07dbea380a721ae:dragged",
							weight: 1,
						},
					],
					receiver: [
						{
							lineUid: "interaction-line:5ec78399d07dbea380a721ae:target",
							weight: 1,
						},
					],
				},
				lines: [
					{
						uid: "interaction-line:5ec78399d07dbea380a721ae:dragged",
						title: "dragged Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "remove",
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
						},
					},
					{
						uid: "interaction-line:5ec78399d07dbea380a721ae:target",
						title: "target Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: OutcomeTableSchema.parse({
							type: "roll-set",
							sets: guaranteedInteractionOutput().sets.map((set) => ({
								...set,
								roll: [
									{
										chance: 1 as const,
										outcome: [
											{
												type: "replace",
												itemUid: "result",
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
									...readOutcomeRollsFn(set),
								],
							})),
						}),
					},
				],
			}),
		);
		expect(runtime.items.find((item) => item.id === "tool")).toBeUndefined();
		expect(runtime.items.find((item) => item.item.uid === "result")).toMatchObject({
			item: {
				uid: "result",
			},
			location: targetLocation,
		});
		const output = runtime.items.find((item) => item.item.uid === "output");
		if (output?.location.scope !== "board") throw new Error("Expected Board output.");
		expect(
			Math.abs(output.location.position.x - 7) + Math.abs(output.location.position.y - 1),
		).toBe(1);
	});

	it("evaluates dragged set and result gates at its own pinned origin after target removal", () => {
		const outcome = guaranteedInteractionOutput();
		outcome.sets[0].enable = "condition:target-at-origin";
		const leaf = readOutcomeRollsFn(outcome.sets[0])[0].outcome[0];
		const gates = readOutcomeConditionsFn(leaf);
		if (gates === undefined) throw new Error("Expected conditional fixture outcome.");
		Object.assign(leaf, {
			...gates,
			enable: "condition:target-at-origin",
		});
		const rule = {
			rule: {
				uid: "interaction:8304509f9a82f34ed913489a",
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: "target",
				},
				dragged: [
					{
						lineUid: "interaction-line:8304509f9a82f34ed913489a:dragged",
						weight: 1,
					},
				],
				receiver: [
					{
						lineUid: "interaction-line:8304509f9a82f34ed913489a:target",
						weight: 1,
					},
				],
			},
			lines: [
				{
					uid: "interaction-line:8304509f9a82f34ed913489a:dragged",
					title: "dragged Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: OutcomeTableSchema.parse({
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
											enable: "condition:always",
											disable: "condition:never",
										},
									],
								},
							],
						})),
					}),
				},
				{
					uid: "interaction-line:8304509f9a82f34ed913489a:target",
					title: "target Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								enable: "condition:always",
								disable: "condition:never",
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "remove",
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
								],
							},
						],
					},
				},
			],
		} satisfies createInteractionTestConfig.Binding;
		const config = createInteractionTestConfig({
			board: {
				width: 9,
				height: 3,
			},
			...rule,
		});

		config.items.source.conditions.push({
			uid: "condition:target-at-origin",
			title: "Receiver at the captured origin",
			ruleSets: [
				{
					uid: "ruleset:target-at-origin",
					title: "Receiver at the captured origin",
					rules: [
						{
							type: "range",
							min: 1,
							query: {
								distance: "self",
								selector: {
									type: "item",
									itemUid: "source",
								},
							},
							not: false,
						},
					],
					not: false,
				},
			],
		});
		const runtime = Effect.runSync(runInteractionFx(rule, config));
		expect(runtime.items.find((item) => item.id === "receiver")).toBeUndefined();
		expect(runtime.items.filter((item) => item.item.uid === "output")).toHaveLength(1);
	});
});
