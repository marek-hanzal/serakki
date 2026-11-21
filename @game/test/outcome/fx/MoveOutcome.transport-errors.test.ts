import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import {
	createEngineFixtureFx,
	createStartedEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { TransportTestUids as T, createConfigFn } from "./MoveOutcome.transport.test/fixture";
const L = {
	expiry: 701,
} as const;

it.effect(
	"blocks on output overflow after transport, rolls back its room and effects while retaining issued IDs, then retries when capacity returns",
	() =>
		Effect.gen(function* () {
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
						itemUid: T.reward,
						placement: "drop",
						quantity: {
							min: 2,
							max: 2,
						},
					},
				],
			});
			config.items[T.blocker] = {
				...config.items[T.reward],
				uid: T.blocker,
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
			const home = config.spaces.find(({ uid }) => uid === T.initial);
			if (home === undefined) throw new Error("Transport retry lost its home.");
			home.board = [
				{
					itemUid: T.owner,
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
			const prepared = prepareGameConfigFn(config);
			const engine = yield* createStartedEngineFixtureFx({
				config: prepared,
			});
			const initial = engine.readCheckpointFn();
			const source = initial.state.items.find(({ itemUid }) => itemUid === T.owner),
				receiver = initial.state.items.find(({ itemUid }) => itemUid === T.portal);
			if (source === undefined || receiver === undefined)
				throw new Error("Transport retry lost its participants.");
			engine.resultFn(engine.startLineFn(source.id, T.run));
			engine.resultFn(engine.advanceFn());
			const running = engine.readCheckpointFn();
			const blockedReply = engine.advanceFn();
			engine.resultFn(blockedReply);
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
			expect(blocked.state.spaces.some(({ ownerId }) => ownerId === receiver.id)).toBe(false);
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
			restored.resultFn(restored.advanceFn(2));
			const final = restored.readCheckpointFn();
			expect(final.state.jobs).toEqual([]);
			const inventory = final.state.spaces.find(
				({ ownerId, creatingDef }) => ownerId === receiver.id && creatingDef === T.room,
			);
			if (inventory === undefined) throw new Error("Retried transport lost its Inventory.");
			expect(final.state.items.find(({ id }) => id === receiver.id)?.revision).not.toBe(
				receiver.revision,
			);
			expect(final.state.items.find(({ id }) => id === source.id)?.location.space).toBe(
				inventory.id,
			);
			expect(final.state.items.filter(({ itemUid }) => itemUid === T.reward)).toHaveLength(2);
		}),
);
