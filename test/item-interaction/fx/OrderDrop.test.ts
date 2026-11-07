import { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";
import { requireReactionLinesFn } from "~test/reaction/support/requireReactionLinesFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import { DropItemRejectedReason } from "~/item-interaction/constant/DropItemRejectedReason";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { configFn, locationFn } from "~test/outcome/fx/OrderOutcome.test/fixture";

it("returns a blocked public Apply/Receive drop when no Order target accepts, without publishing the attempt", () => {
	const config = configFn();
	const orderLine = requireReactionLinesFn(config.items.water.reactions?.[0])[0];
	config.items.water.reactions = undefined;
	orderLine.input = [];

	config.items.water.interactions = [
		{
			uid: "interaction:order-drop",
			on: "apply",
			selector: {
				type: "item",
				itemUid: "tool",
			},
			dragged: DirectOutcomePlanSchema.parse(orderLine.outcome),
		},
	];
	const result = Effect.runSync(
		Effect.gen(function* () {
			const source = yield* spawnItemFx({
				id: "source",
				itemUid: "water",
				location: locationFn(0),
			});
			const target = yield* spawnItemFx({
				id: "target",
				itemUid: "tool",
				location: locationFn(1),
			});
			const before = yield* readRuntimeFx();
			const command = {
				kind: "exact",
				source: {
					itemId: source.id,
					revision: source.revision,
					location: locationFn(0),
				},
				target: {
					kind: "slot",
					location: locationFn(1),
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
