import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";

const boardItem = (id: "source" | "target", itemId: "source" | "target", x: number) => ({
	id: `runtime:${id}`,
	itemUid: itemId,
	location: {
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x,
			y: 0,
		},
	},
});

const interactionAttemptFx = () =>
	Effect.gen(function* () {
		const before = yield* readRuntimeFx();
		const source = before.items.find((item) => item.id === "runtime:source");
		const target = before.items.find((item) => item.id === "runtime:target");
		if (source === undefined || target === undefined) {
			return yield* Effect.die(new Error("Expected interaction participants."));
		}
		const attempt = yield* Effect.result(
			applyReceiveItemsFx({
				sourceItemId: source.id,
				sourceRevision: source.revision,
				targetItemId: target.id,
				targetRevision: target.revision,
			}),
		);
		return {
			after: yield* readRuntimeFx(),
			attempt,
			before,
		};
	});

const blockedOutputState = () =>
	({
		cheats: {
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		spaceUidByInstance: {
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
		},
		items: [
			boardItem("source", "source", 0),
			boardItem("target", "target", 1),
			{
				id: "runtime:blocker",
				itemUid: "blocker",
				location: {
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: 2,
						y: 0,
					},
				},
			},
		],
		jobs: [],
	}) satisfies StateSchema.Type;

describe("applyReceiveItemsFx atomicity", () => {
	it.each([
		"apply",
		"receive",
	] as const)("applies the %s owner's Outcomes before the counterparty", (on) => {
		const config = createInteractionTestConfig({
			rule: {
				uid: "owner-first",
				on,
				selector: {
					type: "item",
					itemUid: on === "apply" ? "target" : "source",
				},
				dragged: {
					type: "sequence",
					outcome: [
						{
							type: "time",
							time: on === "apply" ? 900 : 1000,
						},
					],
				},
				receiver: {
					type: "sequence",
					outcome: [
						{
							type: "time",
							time: on === "apply" ? 1000 : 900,
						},
					],
				},
			},
			board: {
				width: 3,
				height: 1,
			},
		});
		config.counters = [
			{
				uid: "life",
				title: "Life",
			},
		];
		if (on === "receive") {
			config.items.target.interactions = config.items.source.interactions;
			delete config.items.source.interactions;
		}
		const result = Effect.runSync(
			interactionAttemptFx().pipe(
				useGameFx({
					config,
					state: blockedOutputState(),
				}),
			),
		);
		expect(Result.isSuccess(result.attempt)).toBe(true);
		expect(result.after.time).toBe(1000);
	});

	it("rolls back busy source removal, paid work and Counter debit when the later output blocks", () => {
		const config = createInteractionTestConfig({
			board: {
				width: 3,
				height: 1,
			},
			rule: {
				uid: "interaction:924cd225c5f8cd3174be6799",
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: "target",
				},
				dragged: {
					type: "sequence",
					outcome: [
						{
							type: "remove",
						},
					],
				},
				receiver: {
					type: "sequence",
					available: "life-available",
					outcome: [
						{
							type: "counter",
							counterUid: "life",
							delta: -1,
						},
						{
							type: "item",
							subject: "item",
							itemUid: "output",
							placement: "drop",
							quantity: {
								min: 3,
								max: 3,
							},
						},
					],
				},
			},
		});
		config.counters = [
			{
				uid: "life",
				title: "Life",
			},
		];
		config.items.target.counters = [
			{
				uid: "life",
				initial: 1,
				min: 0,
			},
		];
		config.items.source.conditions.push(
			ConditionSchema.parse({
				uid: "life-available",
				title: "Life available",
				root: {
					type: "counter",
					counterUid: "life",
					min: 1,
				},
			}),
		);
		config.items.source.production = {
			lines: [
				{
					uid: "paid",
					title: "Paid",
					ui: "default",
					runtimeMs: 1000,
					input: [],
					outcome: {
						type: "sequence",
						outcome: [],
					},
				},
			],
		};
		const state = blockedOutputState();
		const target = state.items.find(({ id }) => id === "runtime:target");
		if (target === undefined) throw new Error("Missing target");
		const withLife: StateSchema.Type = {
			...state,
			jobs: [
				{
					id: "job:source",
					ownerItemId: "runtime:source",
					productionUid: "paid",
					durationMs: 1000,
					remainingMs: 600,
				},
			],
			items: state.items.map((item) =>
				item === target
					? {
							...item,
							counters: {
								life: {
									min: 0,
									value: 1,
								},
							},
						}
					: item,
			),
		};

		const result = Effect.runSync(
			interactionAttemptFx().pipe(
				useGameFx({
					config,
					state: withLife,
				}),
			),
		);

		expect(Result.isFailure(result.attempt)).toBe(true);
		if (Result.isFailure(result.attempt)) {
			expect(result.attempt.failure).toMatchObject({
				_tag: "PlacementUnavailableError",
				itemUid: "output",
				remainingQuantity: 2,
			});
		}
		expect(result.after).toEqual(result.before);
	});
});
