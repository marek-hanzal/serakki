import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import {
	createInteractionTestConfig,
	guaranteedInteractionOutput,
} from "~test/item-apply-receive/support/createInteractionTestConfig";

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

describe("applyReceiveItemsFx atomicity", () => {
	it("rolls back source consumption when optional output cannot fit completely", () => {
		const config = createInteractionTestConfig({
			lines: [
				{
					uid: "interaction-line:924cd225c5f8cd3174be6799:target",
					title: "target Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: guaranteedInteractionOutput({
						quantity: 2,
					}),
				},
				{
					uid: "interaction-line:924cd225c5f8cd3174be6799:dragged",
					title: "dragged Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: [
						{
							weight: 1,
							enable: "condition:always",
							disable: "condition:never",
							roll: [
								{
									type: "guaranteed",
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
			],
			board: {
				width: 3,
				height: 1,
			},
			rule: {
				uid: "interaction:924cd225c5f8cd3174be6799",
				on: "apply" as const,
				first: "dragged",
				selector: {
					type: "item",
					itemUid: "target",
				},
				dragged: [
					{
						lineUid: "interaction-line:924cd225c5f8cd3174be6799:dragged",
						weight: 1,
					},
				],
				receiver: [
					{
						lineUid: "interaction-line:924cd225c5f8cd3174be6799:target",
						weight: 1,
					},
				],
			},
		});
		const result = Effect.runSync(
			interactionAttemptFx().pipe(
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
