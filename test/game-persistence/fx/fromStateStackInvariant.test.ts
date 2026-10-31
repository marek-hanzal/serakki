import { constantConditions } from "~test/condition/support/constantConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";

import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

const baseConfig = createJobTestConfig();
const config = GameConfigSchema.parse({
	...baseConfig,
	items: {
		...baseConfig.items,
		forge: {
			...constantConditions,
			...baseConfig.items.forge,

			lifetime: {
				durationMs: 1_000,
				lines: [],
			},
			interval: {
				intervalMs: 1_000,
				lines: [],
			},
		},
	},
});
const origin = {
	scope: "board",
	space: readSpaceInstanceIdFn({
		spaceUid: "remote",
	}),
	position: {
		x: 1,
		y: 1,
	},
} as const;
const formsFn = (depth: number): StateSchema.Type["items"] =>
	Array.from(
		{
			length: depth,
		},
		(_, index) => ({
			id: `form:${index}`,
			itemUid: "tool",
			location:
				index === 0
					? origin
					: {
							scope: "stack",
							ownerItemId: `form:${index - 1}`,
						},
		}),
	);
const stateFn = (items: StateSchema.Type["items"]) =>
	StateSchema.parse({
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		entrySeen: false,
		simpleMode: false,
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		spaceUidByInstance: {
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
			[origin.space]: "remote",
		},
		items,
		jobs: [],
		jobQueue: [],
	});

it.each([
	{
		name: "missing successor",
		items: formsFn(2).slice(1),
		issue: {
			itemId: "form:1",
			ownerItemId: "form:0",
			reason: "owner-missing",
		},
	},
	{
		name: "two predecessors of one successor",
		items: formsFn(3).map((item) =>
			item.location.scope === "stack"
				? {
						...item,
						location: {
							scope: "stack" as const,
							ownerItemId: "form:0",
						},
					}
				: item,
		),
		issue: {
			itemId: "form:2",
			ownerItemId: "form:0",
			reason: "multiple-predecessors",
		},
	},
	{
		name: "65 forms",
		items: formsFn(65),
		issue: {
			itemId: "form:0",
			reason: "depth-exceeded",
			depth: 65,
			maxDepth: 64,
		},
	},
])("rejects a decoded stack with $name before hydration", ({ items, issue }) => {
	const state = stateFn(items);
	const result = Effect.runSync(
		decodeSerakkiSaveFx(
			encodeSerakkiSaveFn({
				version: "1.0",
				state,
			}),
		).pipe(
			Effect.flatMap((saved) =>
				fromStateFx({
					state: saved.state,
				}),
			),
			useGameFx({
				config,
			}),
			Effect.result,
		),
	);
	expect(Result.isFailure(result)).toBe(true);
	if (Result.isFailure(result))
		expect(result.failure).toMatchObject({
			_tag: "RuntimeInvalidError",
			result: {
				issues: [
					{
						type: "item:stack",
						...issue,
					},
				],
			},
		});
});

it("round-trips 64 exact forms, mutable predecessor state and independent rooms at the current top origin", () => {
	const originalId = "form:63";
	const originalRoom = readSpaceInstanceIdFn({
		ownerItemId: originalId,
		spaceUid: "room-7",
	});
	const topRoom = readSpaceInstanceIdFn({
		ownerItemId: "form:0",
		spaceUid: "room-7",
	});
	const state = stateFn([
		...formsFn(64).map((item, index) => {
			if (index === 0)
				return {
					...item,
					inventories: {
						"room-7": topRoom,
					},
				};
			if (index !== 63) return item;
			return {
				...item,
				itemUid: "forge",

				mergeSequence: 7,
				schedule: {
					remainingDurationMs: 700,
					remainingIntervalMs: 300,
					pulseSequence: 4,
				},
				inventories: {
					"room-7": originalRoom,
				},
			};
		}),
		{
			id: "stored-tool",
			itemUid: "tool",
			location: {
				scope: "input",
				ownerItemId: originalId,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
				inputIndex: 1,
			},
		},
	]);
	state.spaceUidByInstance[originalRoom] = "room-7";
	state.spaceUidByInstance[topRoom] = "room-7";
	state.defaultProductionByOwnerItemId = {
		[originalId]: null,
	};
	const result = Effect.runSync(
		Effect.gen(function* () {
			const first = yield* fromStateFx({
				state,
			});
			const saved = fromRuntimeFn({
				runtime: first,
			});
			const decoded = yield* decodeSerakkiSaveFx(
				encodeSerakkiSaveFn({
					version: "1.0",
					state: saved,
				}),
			);
			const second = yield* fromStateFx({
				state: decoded.state,
			});
			const stored = second.items.find(({ id }) => id === "stored-tool");
			if (stored === undefined) throw new Error("Missing retained material.");
			return {
				first,
				second,
				saved,
				physical: yield* readItemPhysicalContextFx({
					item: stored,
					runtime: second,
				}),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.saved).toEqual(state);
	expect(
		fromRuntimeFn({
			runtime: result.second,
		}),
	).toEqual(state);
	expect(result.physical.origin).toEqual(origin);
	expect(result.second.items.map(({ id }) => id)).toEqual(state.items.map(({ id }) => id));
	expect(result.second.items.map(({ revision }) => revision)).not.toEqual(
		result.first.items.map(({ revision }) => revision),
	);
});

it.each([
	"active",
	"queued",
] as const)("rejects sleeping %s work hidden behind a held material top", (work) => {
	const state = stateFn([
		{
			id: "holder",
			itemUid: "forge",
			location: origin,
			schedule: {
				remainingDurationMs: 1_000,
				remainingIntervalMs: 1_000,
			},
		},
		{
			id: "held-top",
			itemUid: "tool",
			location: {
				scope: "input",
				ownerItemId: "holder",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
				inputIndex: 1,
			},
		},
		{
			id: "sleeping",
			itemUid: "forge",
			location: {
				scope: "stack",
				ownerItemId: "held-top",
			},
			schedule: {
				remainingDurationMs: 700,
				remainingIntervalMs: 300,
			},
		},
	]);
	const intent = {
		id: "work:sleeping",
		ownerItemId: "sleeping",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "line:forge:run",
		}),
	};
	if (work === "active") {
		state.jobs = [
			{
				lineUid: "line:forge:run",
				...intent,
				durationMs: 1_000,
				remainingMs: 500,
			},
		];
		state.items.push(
			...Array.from(
				{
					length: 3,
				},
				(_, index) => ({
					id: `paid:water:${index}`,
					itemUid: "water",
					location: {
						scope: "job" as const,
						jobId: intent.id,
						inputIndex: 0,
					},
				}),
			),
			{
				id: "paid:tool",
				itemUid: "tool",
				location: {
					scope: "reserved",
					jobId: intent.id,
					inputIndex: 1,
				},
			},
		);
	} else
		state.jobQueue = [
			intent,
		];
	const result = Effect.runSync(
		fromStateFx({
			state,
		}).pipe(
			useGameFx({
				config,
			}),
			Effect.result,
		),
	);
	expect(Result.isFailure(result)).toBe(true);
	if (Result.isFailure(result))
		expect(result.failure).toMatchObject({
			_tag: "RuntimeInvalidError",
			result: {
				issues: [
					{
						type: "job:owner-not-on-grid",
						ownerItemId: "sleeping",
					},
				],
			},
		});
});
