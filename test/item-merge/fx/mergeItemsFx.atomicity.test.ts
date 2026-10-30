import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { mergeItemsFx } from "~/item-merge/fx/mergeItemsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import {
	createMergeTestConfig,
	guaranteedMergeOutput,
} from "~test/item-merge/support/createMergeTestConfig";

const boardItem = (id: "source" | "target", itemId: "source" | "target", x: number) => ({
	id: `runtime:${id}`,
	itemUid: itemId,
	location: {
		scope: "board" as const,
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x,
			y: 0,
		},
	},
});

const mergeAttemptFx = () =>
	Effect.gen(function* () {
		const before = yield* readRuntimeFx();
		const source = before.items.find((item) => item.id === "runtime:source");
		const target = before.items.find((item) => item.id === "runtime:target");
		if (source === undefined || target === undefined) {
			return yield* Effect.die(new Error("Expected merge participants."));
		}
		const attempt = yield* Effect.result(
			mergeItemsFx({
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
			enabled: false,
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
					scope: "board" as const,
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
		jobQueue: [],
		jobs: [],
	}) satisfies StateSchema.Type;

describe("mergeItemsFx atomicity", () => {
	it("rolls back source consumption when optional output cannot fit completely", () => {
		const config = createMergeTestConfig({
			board: {
				width: 3,
				height: 1,
			},
			rule: {
				target: {
					type: "item",
					itemUid: "target",
				},
				action: "consume",
				effect: "keep",
				outcome: guaranteedMergeOutput({
					quantity: 2,
				}),
			},
		});
		const result = Effect.runSync(
			mergeAttemptFx().pipe(
				useGameFx({
					config,
					state: blockedOutputState(),
				}),
			),
		);

		expect(Result.isFailure(result.attempt)).toBe(true);
		if (Result.isFailure(result.attempt)) {
			expect(result.attempt.failure).toMatchObject({
				_tag: "PlacementUnavailableError",
				itemUid: "output",
				remainingQuantity: 1,
			});
		}
		expect(result.after).toEqual(result.before);
	});
});
