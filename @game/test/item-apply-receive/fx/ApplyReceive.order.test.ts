import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import type { z } from "zod";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import type { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";
import {
	BranchOrderUids as L,
	receiveConfig,
	subjectConfig,
} from "./ApplyReceive.order.test/fixture";

const applyReceiveFn = (
	fixture: Effect.Success<ReturnType<typeof createDropFixtureFx>>,
	source: z.infer<typeof StateItemSchema>,
	target: z.infer<typeof StateItemSchema>,
) =>
	fixture.commandFn({
		op: "internal.applyReceive",
		payload: {
			sourceItemId: source.id,
			sourceRevision: source.revision,
			targetItemId: target.id,
			targetRevision: target.revision,
		},
	});

describe("Apply/Receive branch order", () => {
	it.effect("runs the Receive owner's Target branch before the Dragged branch", () =>
		Effect.gen(function* () {
			const fixture = yield* createDropFixtureFx(receiveConfig),
				incoming = fixture.spawnFn(U.source, 0),
				receiver = fixture.spawnFn(U.target, 1);
			const reply = applyReceiveFn(fixture, incoming, receiver);
			expect(reply.outcome).toMatchObject({
				kind: "ok",
				result: {
					event: {
						on: "receive",
					},
				},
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
	it.effect(
		"rejects the whole interaction when an earlier branch destroys the later branch's subject",
		() =>
			Effect.gen(function* () {
				const fixture = yield* createDropFixtureFx(subjectConfig),
					owner = fixture.spawnFn(U.source, 0);
				fixture.resultFn(fixture.startLineFn(owner.id, L.stock));
				fixture.resultFn(fixture.advanceFn());
				const before = fixture.readCheckpointFn(),
					parent = before.state.items.find(({ id }) => id === owner.id),
					child = before.state.items.find(({ itemUid }) => itemUid === U.target);
				if (parent === undefined || child === undefined)
					throw new Error("Subject fixture lost its Inventory pair.");
				expect(child.location.space).not.toBe(parent.location.space);
				const reply = applyReceiveFn(fixture, parent, child);
				expect(reply.outcome).toEqual({
					kind: "error",
					error: {
						code: EngineErrorCode.InteractionUnavailableError,
						interactionUid: L.apply,
						branch: "target",
						detail: {
							reason: "subject-changed",
							itemId: child.id,
						},
					},
				});
				expect(reply.events).toEqual([]);
				const after = fixture.readCheckpointFn();
				expect(after.state).toEqual(before.state);
				// The drawn Remove ran in the rejected candidate; its draw does not survive.
				expect(after.random).toEqual(before.random);
			}),
	);
});
