import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import { configFn, OrderTestUids as U } from "~test/outcome/fx/OrderOutcome.test/fixture";
import { createDropFixtureFx, exactReferenceFn } from "../support/dropItemFixture";

it.effect(
	"returns a blocked public Apply/Receive drop when no Order target accepts, without publishing the attempt",
	() =>
		Effect.gen(function* () {
			// An empty Board leaves the authored Order without any forge to accept it.
			const config = configFn({
				board: {
					home: [],
				},
			});
			const { uid, intervalMs, available, ...plan } = config.items[U.water].interval![0]!;
			config.items[U.water].interval = undefined;
			config.items[U.water].interactions = [
				{
					uid: 206,
					on: "apply",
					selector: {
						type: "item",
						itemUid: U.tool,
					},
					dragged: InteractionBranchSchema.parse(plan),
				},
			];
			const fixture = yield* createDropFixtureFx(config),
				source = fixture.spawnFn(U.water, 0),
				target = fixture.spawnFn(U.tool, 1);
			expect(
				fixture.previewWithLeaseFn(source, {
					kind: "slot",
					location: target.location,
					occupant: {
						itemId: target.id,
						itemUid: target.itemUid,
					},
				}).kind,
			).toBe("interaction");
			const before = fixture.readCheckpointFn();
			const { result, reply } = fixture.dropFn({
				kind: "exact",
				source: exactReferenceFn(source),
				target: {
					kind: "slot",
					location: target.location,
					occupant: {
						itemId: target.id,
						revision: target.revision,
					},
				},
			});
			expect(result).toMatchObject({
				kind: "reject",
				reason: "blocked",
			});
			expect(reply.events).toEqual([]);
			const after = fixture.readCheckpointFn();
			expect(after.state).toEqual(before.state);
			expect(after.random).toEqual(before.random);
			expect(after.sequence).toBe(before.sequence);
			expect(after.identityCursor).toBeGreaterThan(before.identityCursor);
		}),
);
