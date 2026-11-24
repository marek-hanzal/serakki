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
			const { result } = fixture.dropFn(exactDropCommandFn(incoming, receiver));
			expect(result).toMatchObject({
				kind: "interaction",
				on: "receive",
			});
			const { items } = fixture.readCheckpointFn().state;
			expect(items.map((item) => item.counters?.[L.counter]?.value)).toEqual([
				1,
				1,
			]);
			// Each counter change issues a revision, so the earlier issue marks the branch that ran first.
			const revisionFn = (id: number) => items.find((item) => item.id === id)?.revision ?? 0;
			expect(revisionFn(receiver.id)).toBeLessThan(revisionFn(incoming.id));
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
			expect(fixture.readCheckpointFn()).toEqual(before);
		}),
	);
});
