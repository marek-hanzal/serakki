import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { configFn } from "~test/outcome/fx/OrderOutcome.test/fixture";
import { createDropFixtureFx, exactReferenceFn } from "../support/dropItemFixture";

it("returns a blocked public Apply/Receive drop when no Order target accepts, without publishing the attempt", async () => {
	const config = configFn();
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
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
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
				expect(
					fixture.dropFn({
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
					}).result,
				).toMatchObject({
					kind: "reject",
					reason: "blocked",
				});
				const after = fixture.readCheckpointFn();
				expect(after.state).toEqual(before.state);
				expect(after.random).toEqual(before.random);
				expect(after.sequence).toBe(before.sequence);
				// The rejected candidate issued a receiver revision outside World rollback.
				expect(after.identityCursor).toBe(before.identityCursor + 1);
			}),
		),
	);
});
