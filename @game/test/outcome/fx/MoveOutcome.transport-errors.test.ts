import { SettlementTestUids as S, tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { TransportTestUids as T, createConfigFn } from "./MoveOutcome.transport.test/fixture";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
const L = {
	expiry: 701,
} as const;

it("blocks on output overflow after transport, rolls back its room and effects while retaining issued IDs, then retries when capacity returns", async () => {
	const config = createConfigFn({
		type: "inventory",
		spaceUid: T.room,
	});
	const interaction = config.items[T.portal].interactions?.[0];
	if (interaction?.dragged === undefined) throw new Error("Missing incoming transport.");
	const transport = InteractionBranchSchema.options[1].parse({
		type: "roll",
		roll: readOutcomeRollsFn(readOutcomeSetsFn(interaction.dragged)[0]),
	});
	interaction.dragged = transport;
	transport.roll.push({
		chance: 1,
		outcome: [
			{
				type: "item",
				subject: "item",
				itemUid: S.reward,
				placement: "drop",
				quantity: {
					min: 2,
					max: 2,
				},
			},
		],
	});
	config.items[T.blocker] = {
		...config.items[S.reward],
		uid: T.blocker,
		conditions: [],
		interval: [
			{
				uid: L.expiry,
				intervalMs: 300,
				...tableFn([
					{
						type: "remove",
					},
				]),
			},
		],
	};
	const home = config.spaces.find(({ uid }) => uid === S.initial);
	if (home === undefined) throw new Error("Transport retry lost its home.");
	home.board = [
		{
			itemUid: S.owner,
			x: 0,
			y: 0,
		},
		{
			itemUid: T.portal,
			x: 1,
			y: 0,
		},
		{
			itemUid: T.blocker,
			x: 2,
			y: 0,
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const prepared = prepareGameConfigFn(config);
				const engine = yield* createEngineFixtureFx({
					config: prepared,
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const initial = engine.readCheckpointFn();
				const source = initial.state.items.find(({ itemUid }) => itemUid === S.owner),
					receiver = initial.state.items.find(({ itemUid }) => itemUid === T.portal);
				if (source === undefined || receiver === undefined)
					throw new Error("Transport retry lost its participants.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: source.id,
							productionUid: S.run,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const running = engine.readCheckpointFn();
				const blockedReply = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(blockedReply.outcome.kind).toBe("ok");
				const blocked = engine.readCheckpointFn();
				expect(blocked.state.jobs).toMatchObject([
					{
						id: running.state.jobs[0]?.id,
						remainingMs: 0,
					},
				]);
				expect(blocked.identityCursor).toBeGreaterThan(running.identityCursor);
				expect(blocked.random).toEqual(running.random);
				expect(blocked.state.spaces).toEqual(running.state.spaces);
				expect(blocked.state.spaces.some(({ ownerId }) => ownerId === receiver.id)).toBe(
					false,
				);
				expect(blocked.state.items.find(({ id }) => id === receiver.id)?.revision).toBe(
					receiver.revision,
				);
				expect(blocked.state.items.find(({ id }) => id === source.id)?.location).toEqual(
					source.location,
				);
				expect(blockedReply.events).toEqual([]);
				const restored = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint: blocked,
					},
				});
				expect(restored.readCheckpointFn()).toEqual(blocked);
				expect(
					restored.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 2,
						},
					}).outcome.kind,
				).toBe("ok");
				const final = restored.readCheckpointFn();
				expect(final.state.jobs).toEqual([]);
				const inventory = final.state.spaces.find(
					({ ownerId, creatingDef }) => ownerId === receiver.id && creatingDef === T.room,
				);
				if (inventory === undefined)
					throw new Error("Retried transport lost its Inventory.");
				expect(final.state.items.find(({ id }) => id === receiver.id)?.revision).not.toBe(
					receiver.revision,
				);
				expect(final.state.items.find(({ id }) => id === source.id)?.location.space).toBe(
					inventory.id,
				);
				expect(
					final.state.items.filter(({ itemUid }) => itemUid === S.reward),
				).toHaveLength(2);
			}),
		),
	);
});
it("keeps direct transport's original placement failure and does not publish the rejected draft", async () => {
	const config = createConfigFn(
		{
			type: "space",
			spaceUid: S.remote,
		},
		2,
	);
	config.start.initialSpaceUids = [
		S.initial,
		S.remote,
	];
	const home = config.spaces.find(({ uid }) => uid === S.initial),
		remote = config.spaces.find(({ uid }) => uid === S.remote);
	if (home === undefined || remote === undefined)
		throw new Error("Direct transport lost its Boards.");
	home.board = [
		{
			itemUid: S.owner,
			x: 0,
			y: 0,
		},
		{
			itemUid: T.portal,
			x: 1,
			y: 0,
		},
	];
	remote.board = [
		{
			itemUid: S.reward,
			x: 0,
			y: 0,
		},
		{
			itemUid: S.reward,
			x: 1,
			y: 0,
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const before = engine.readCheckpointFn();
				const source = before.state.items.find(({ itemUid }) => itemUid === S.owner),
					receiver = before.state.items.find(({ itemUid }) => itemUid === T.portal);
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
		),
	);
});
