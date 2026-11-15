import {
	InteractionTestUids as U,
	interactionCheckpointFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { commitInteractionFx } from "~test/item-apply-receive/support/commitInteractionFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";

const L = {
	ownerFirst: 601,
	lateBlock: 602,
	life: 701,
	lifeAvailable: 702,
	paid: 801,
} as const;
const R = {
	source: {
		id: 1001,
		revision: 2001,
	},
	target: {
		id: 1002,
		revision: 2002,
	},
} as const;
const boardItem = (
	reference: {
		readonly id: number;
		readonly revision: number;
	},
	itemUid: number,
	x: number,
) => ({
	...reference,
	itemUid,
	location: {
		space: 1,
		position: {
			x,
			y: 0,
		},
	},
});

const interactionAttemptFx = () =>
	Effect.gen(function* () {
		const before = yield* readRuntimeFx();
		const attempt = yield* Effect.result(commitInteractionFx(1001, 1002));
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
		currentSpace: 1,
		spaces: [
			{
				id: 1,
				ownerId: 0,
				creatingDef: U.home,
				activeDef: U.home,
			},
		],
		items: [
			boardItem(R.source, U.source, 0),
			boardItem(R.target, U.target, 1),
			{
				id: 1003,
				revision: 2003,
				itemUid: U.blocker,
				location: {
					space: 1,
					position: {
						x: 2,
						y: 0,
					},
				},
			},
		],
		jobs: [],
	}) satisfies StateSchema.Type;

describe("Apply/Receive atomicity", () => {
	it.each([
		"apply",
		"receive",
	] as const)("applies the %s owner's Outcomes before the counterparty", (on) => {
		const config = createInteractionTestConfig({
			rule: {
				uid: L.ownerFirst,
				on,
				selector: {
					type: "item",
					itemUid: on === "apply" ? U.target : U.source,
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
				uid: L.life,
				title: "Life",
			},
		];
		if (on === "receive") {
			config.items[U.target].interactions = config.items[U.source].interactions;
			delete config.items[U.source].interactions;
		}
		const result = Effect.runSync(
			interactionAttemptFx().pipe(
				useGameFx({
					config,
					checkpoint: interactionCheckpointFn(blockedOutputState()),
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
				uid: L.lateBlock,
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: U.target,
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
					available: L.lifeAvailable,
					outcome: [
						{
							type: "counter",
							counterUid: L.life,
							delta: -1,
						},
						{
							type: "item",
							subject: "item",
							itemUid: U.output,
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
				uid: L.life,
				title: "Life",
			},
		];
		config.items[U.target].counters = [
			{
				uid: L.life,
				initial: 1,
				min: 0,
			},
		];
		config.items[U.source].conditions.push(
			ConditionSchema.parse({
				uid: L.lifeAvailable,
				title: "Life available",
				root: {
					type: "counter",
					counterUid: L.life,
					min: 1,
				},
			}),
		);
		config.items[U.source].production = {
			lines: [
				{
					uid: L.paid,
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
		const target = state.items.find(({ id }) => id === 1002);
		if (target === undefined) throw new Error("Missing target");
		const withLife: StateSchema.Type = {
			...state,
			jobs: [
				{
					id: 3001,
					ownerItemId: 1001,
					productionUid: L.paid,
					durationMs: 1000,
					remainingMs: 600,
				},
			],
			items: state.items.map((item) =>
				item === target
					? {
							...item,
							counters: {
								[L.life]: {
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
					checkpoint: interactionCheckpointFn(withLife),
				}),
			),
		);

		expect(Result.isFailure(result.attempt)).toBe(true);
		if (Result.isFailure(result.attempt)) {
			expect(result.attempt.failure).toMatchObject({
				_tag: "PlacementUnavailableError",
				reason: "board:full",
			});
		}
		expect(result.after).toEqual(result.before);
	});
});
