import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";

import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import { DropItemRejectedReason } from "~/item-interaction/constant/DropItemRejectedReason";

import { emptyLocation, run, sourceLocation } from "../support/dropItemFixture";

describe("readDropItemPreviewFx / preview", () => {
	it("rejects a stale source before advertising an empty-slot move", () => {
		const preview = run(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					id: "runtime:water",
					itemUid: "water",
					location: sourceLocation,
				});
				return yield* readDropItemPreviewFx({
					kind: "exact",
					source: {
						itemId: source.id,
						revision: "revision:stale",
						location: sourceLocation,
					},
					target: {
						kind: "slot",
						location: emptyLocation,
						occupant: null,
					},
				});
			}),
		);

		expect(preview).toEqual({
			kind: DropItemResultKind.Reject,
			reason: DropItemRejectedReason.StaleSource,
		});
	});
});
