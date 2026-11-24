import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { exactDropCommandFn } from "~test/item-apply-receive/support/attemptInteractionFx";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";
import {
	BranchOrderUids as L,
	receiveConfig,
	selfOrderConfig,
} from "./ApplyReceive.order.test/fixture";

describe("Apply/Receive branch order", () => {
	it.effect("runs the Receive owner's Target branch before the Dragged branch", () =>
		Effect.gen(function* () {
			const fixture = yield* createDropFixtureFx(receiveConfig),
				incoming = fixture.spawnFn(U.source, 0),
				receiver = fixture.spawnFn(U.target, 1);
			const { reply, result } = fixture.dropFn(exactDropCommandFn(incoming, receiver));
			expect(result).toMatchObject({
				kind: "interaction",
				on: "receive",
			});
			expect(reply.events).toEqual([
				expect.objectContaining({
					type: "item:interacted",
					sourceItemId: incoming.id,
					targetItemId: receiver.id,
				}),
				expect.objectContaining({
					type: "counter:changed",
					itemId: receiver.id,
				}),
				expect.objectContaining({
					type: "counter:changed",
					itemId: incoming.id,
				}),
			]);
			expect(
				fixture
					.readCheckpointFn()
					.state.items.map((item) => item.counters?.[L.counter]?.value),
			).toEqual([
				1,
				1,
			]);
		}),
	);
	it.effect("binds a later Recipe and checks the actual Self of the contact", () =>
		Effect.gen(function* () {
			const fixture = yield* createDropFixtureFx(selfOrderConfig);
			const source = fixture.spawnFn(U.source, 0);
			const receiver = fixture.spawnFn(U.target, 1);
			const other = fixture.spawnFn(U.result, 2);
			expect(fixture.dropFn(exactDropCommandFn(source, receiver)).result.kind).toBe(
				"interaction",
			);
			const before = fixture.readCheckpointFn();
			expect(before.state.jobs).toMatchObject([
				{
					ownerItemId: receiver.id,
					productionUid: L.stock,
				},
			]);
			const liveSource = before.state.items.find(({ id }) => id === source.id);
			if (liveSource === undefined) throw new Error("Order fixture lost its contact owner.");
			const refusal = fixture.commandFn({
				op: "ui.interaction.execute",
				payload: exactDropCommandFn(liveSource, other),
			});
			expect(refusal.outcome).toMatchObject({
				kind: "error",
				error: expect.arrayContaining([
					EngineErrorCode.OrderReferenceError,
					[
						Skb3.FailureField.itemUid,
						U.result,
					],
					[
						Skb3.FailureField.productionUid,
						L.stock,
					],
				]),
			});
			expect(refusal.events).toEqual([]);
			expect(fixture.readCheckpointFn()).toEqual(before);
		}),
	);
});
