import type { z } from "zod";
import { Skb2 } from "~/engine-worker/constant/Skb2";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import {
	InteractionTestUids as U,
	interactionCheckpointFn,
	createInteractionTestConfig,
	exactDropCommandFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import type { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
const L = {
	fullBoardUse: 601,
	firstApply: 602,
	laterApply: 603,
	shadowReceive: 604,
	staleRemove: 605,
} as const;
const makeState = ({
	sourceLocation = {
		space: 1,
		position: {
			x: 0,
			y: 0,
		},
	},
	targetLocation = {
		space: 1,
		position: {
			x: 1,
			y: 0,
		},
	},
}: {
	sourceLocation?: z.infer<typeof StateSchema>["items"][number]["location"];
	targetLocation?: z.infer<typeof StateSchema>["items"][number]["location"];
} = {}) =>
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
			{
				id: 1001,
				revision: 2001,
				itemUid: U.source,
				location: sourceLocation,
			},
			{
				id: 1002,
				revision: 2002,
				itemUid: U.target,
				location: targetLocation,
			},
		],
		jobs: [],
	}) satisfies z.infer<typeof StateSchema>;

const selfDrop: InteractionBranchSchema.Type = {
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
							type: "item",
							subject: "self",
							placement: "drop",
						},
					],
				},
			],
		},
	],
};
const createFixtureFx = (config: GameConfigSchema.Type) =>
	createEngineFixtureFx({
		config: prepareGameConfigFn(config),
		initial: {
			kind: "restore",
			checkpoint: interactionCheckpointFn(makeState()),
		},
	});
const participantsFn = (state: z.infer<typeof StateSchema>, reverse = false) => {
	const source = state.items.find((item) => item.id === (reverse ? 1002 : 1001)),
		target = state.items.find((item) => item.id === (reverse ? 1001 : 1002));
	if (!source || !target) throw new Error("Missing participants.");
	return {
		source,
		target,
	};
};
describe("Apply/Receive drops", () => {
	it("reuses the tool's own cell when a use drop has no closer free cell on a full board", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createFixtureFx(
						createInteractionTestConfig({
							board: {
								width: 2,
								height: 1,
							},
							rule: {
								uid: L.fullBoardUse,
								on: "apply",
								selector: {
									type: "item",
									itemUid: U.target,
								},
								dragged: selfDrop,
							},
						}),
					);
					const before = fixture.readCheckpointFn(),
						{ source, target } = participantsFn(before.state);
					const reply = fixture.commandFn({
						op: "interaction.drop",
						payload: exactDropCommandFn(source, target),
					});
					expect(reply.outcome).toMatchObject({
						kind: "ok",
						result: {
							kind: Skb2.DropKind.interaction,
						},
					});
					const after = fixture.readCheckpointFn();
					expect(
						after.state.items.find((item) => item.id === source.id)?.location,
					).toEqual(source.location);
					expect(after.state.items).toHaveLength(2);
					expect(reply.events).toContainEqual(
						expect.objectContaining({
							type: "item:placed",
							itemId: source.id,
							originItemId: source.id,
							location: source.location,
						}),
					);
				}),
			),
		);
	});
	it("lets first Apply Any shadow later Apply and Receive without synthesizing the reverse direction", async () => {
		const config = createInteractionTestConfig({
			rule: [
				{
					uid: L.firstApply,
					on: "apply",
					selector: {
						type: "any",
					},
					dragged: selfDrop,
				},
				{
					uid: L.laterApply,
					on: "apply",
					selector: {
						type: "item",
						itemUid: U.target,
					},
					dragged: selfDrop,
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
												type: "replace",
												itemUid: U.result,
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
		config.items[U.target].interactions = [
			{
				uid: L.shadowReceive,
				on: "receive",
				selector: {
					type: "any",
				},
			},
		];
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createFixtureFx(config),
						{ source, target } = participantsFn(fixture.readCheckpointFn().state);
					const forward = fixture.commandFn({
						op: "interaction.drop",
						payload: exactDropCommandFn(source, target),
					});
					expect(forward.outcome).toMatchObject({
						kind: "ok",
						result: {
							kind: Skb2.DropKind.interaction,
							interactionUid: L.firstApply,
							on: "apply",
						},
					});
					expect(
						fixture.readCheckpointFn().state.items.find((item) => item.id === 1002)
							?.itemUid,
					).toBe(U.target);
					const reverse = participantsFn(fixture.readCheckpointFn().state, true);
					const reply = fixture.commandFn({
						op: "interaction.drop",
						payload: exactDropCommandFn(reverse.source, reverse.target),
					});
					expect(reply.outcome).toMatchObject({
						kind: "ok",
						result: {
							kind: Skb2.DropKind.swap,
						},
					});
					const after = fixture.readCheckpointFn();
					expect(
						after.state.items.find((item) => item.id === reverse.source.id)?.location,
					).toEqual(reverse.target.location);
					expect(
						after.state.items.find((item) => item.id === reverse.target.id)?.location,
					).toEqual(reverse.source.location);
					expect(reply.events).toEqual([
						{
							type: "item:swapped",
							sourceItemId: reverse.source.id,
							sourceItemUid: U.target,
							targetItemId: reverse.target.id,
							targetItemUid: U.source,
							sourceLocation: reverse.source.location,
							targetLocation: reverse.target.location,
						},
					]);
				}),
			),
		);
	});
	it("rejects an exact stale source revision before applying the matching interaction", async () => {
		const config = createInteractionTestConfig({
			rule: {
				uid: L.staleRemove,
				on: "apply",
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
			},
		});
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createFixtureFx(config),
						before = fixture.readCheckpointFn(),
						{ source, target } = participantsFn(before.state),
						command = exactDropCommandFn(source, target);
					const reply = fixture.commandFn({
						op: "interaction.drop",
						payload: {
							...command,
							source: {
								...command.source,
								revision: 9999,
							},
						},
					});
					expect(reply.outcome).toMatchObject({
						kind: "ok",
						result: {
							kind: Skb2.DropKind.reject,
							reason: 3, // SKB2 stale-source in the raw native reply.
							itemId: 1001,
							targetItemId: 1002,
						},
					});
					expect(reply.events).toEqual([]);
					expect(fixture.readCheckpointFn()).toEqual(before);
				}),
			),
		);
	});
});
