import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

const U = {
	source: 1,
	stock: 2,
	portal: 3,
	home: 31,
	remote: 33,
	transport: 601,
} as const;
const config = createTestConfigFn({
	items: [
		{
			uid: U.source,
		},
		{
			uid: U.stock,
		},
		{
			uid: U.portal,
			interactions: [
				{
					uid: U.transport,
					on: "receive",
					selector: {
						type: "any",
					},
					dragged: {
						type: "sequence",
						outcome: [
							{
								type: "item",
								subject: "self",
								placement: "drop",
								destination: {
									type: "space",
									spaceUid: U.remote,
								},
							},
						],
					},
				},
			],
		},
	],
	spaces: [
		{
			uid: U.home,
			width: 2,
			height: 1,
			board: [
				{
					itemUid: U.source,
					x: 0,
					y: 0,
				},
				{
					itemUid: U.portal,
					x: 1,
					y: 0,
				},
			],
		},
		{
			uid: U.remote,
			width: 2,
			height: 1,
			board: [
				{
					itemUid: U.stock,
					x: 0,
					y: 0,
				},
				{
					itemUid: U.stock,
					x: 1,
					y: 0,
				},
			],
		},
	],
	start: {
		timeOfDayMs: 43_200_000,
		currentSpaceUid: U.home,
		initialSpaceUids: [
			U.home,
			U.remote,
		],
	},
});

it.effect(
	"keeps direct transport's original placement failure and does not publish the rejected draft",
	() =>
		Effect.gen(function* () {
			const engine = yield* createStartedEngineFixtureFx({
				config: prepareGameConfigFn(config),
			});
			const before = engine.readCheckpointFn();
			const source = before.state.items.find(({ itemUid }) => itemUid === U.source),
				receiver = before.state.items.find(({ itemUid }) => itemUid === U.portal);
			if (source === undefined || receiver === undefined)
				throw new Error("Direct transport lost its participants.");
			const reply = engine.commandFn({
				op: "internal.applyReceive",
				payload: {
					sourceItemId: source.id,
					sourceRevision: source.revision,
					targetItemId: receiver.id,
					targetRevision: receiver.revision,
				},
			});
			expect(reply.outcome).toMatchObject({
				kind: "error",
				error: [
					EngineErrorCode.DropDestinationUnavailableError,
					[
						Skb3.FailureField.reason,
						"full",
					],
				],
			});
			expect(reply.events).toEqual([]);
			const after = engine.readCheckpointFn();
			expect(after.state).toEqual(before.state);
			expect(after.random).toEqual(before.random);
			expect(after.sequence).toBe(before.sequence);
		}),
);
