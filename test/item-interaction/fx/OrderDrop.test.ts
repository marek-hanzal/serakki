import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import { DropItemRejectedReason } from "~/item-interaction/constant/DropItemRejectedReason";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { configFn } from "~test/outcome/fx/OrderOutcome.test/fixture";

it("returns a blocked public Apply/Receive drop when no Order target accepts, without publishing the attempt", () => {
	const config = configFn();
	const { uid, intervalMs, available, ...plan } = config.items[U.water].interval![0];
	const orderPlan = InteractionBranchSchema.parse(plan);
	config.items[U.water].interval = undefined;
	config.items[U.water].interactions = [
		{
			uid: 206,
			on: "apply",
			selector: {
				type: "item",
				itemUid: U.tool,
			},
			dragged: orderPlan,
		},
	];
	const result = Effect.runSync(
		Effect.gen(function* () {
			const source = yield* spawnItemFx({
				itemUid: U.water,
				spaceUid: U.home,
				position: {
					x: 0,
					y: 0,
				},
			});
			const target = yield* spawnItemFx({
				itemUid: U.tool,
				spaceUid: U.home,
				position: {
					x: 1,
					y: 0,
				},
			});
			const before = yield* readRuntimeFx();
			const command = {
				kind: "exact",
				source: {
					itemId: source.id,
					revision: source.revision,
					location: source.location,
				},
				target: {
					kind: "slot",
					location: target.location,
					occupant: {
						itemId: target.id,
						revision: target.revision,
					},
				},
			} as const;
			const preview = yield* readDropItemPreviewFx(command);
			const drop = yield* dropItemFx(command);
			return {
				before,
				preview,
				drop,
				after: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.preview.kind).toBe(DropItemResultKind.Interaction);
	expect(result.drop).toMatchObject({
		kind: DropItemResultKind.Reject,
		reason: DropItemRejectedReason.Blocked,
	});
	expect(result.after).toEqual(result.before);
});
