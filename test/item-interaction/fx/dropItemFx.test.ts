import { DropItemTestUids as U } from "../support/dropItemFixture";
import { describe, expect, it } from "vitest";
import { Effect } from "effect";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";

import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";

import { emptyLocation, run } from "../support/dropItemFixture";

describe("readDropItemPreviewFx / preview", () => {
	it("rejects a stale source before advertising an empty-slot move", () => {
		const preview = run(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				return yield* readDropItemPreviewFx({
					kind: "exact",
					source: {
						itemId: source.id,
						revision: source.revision + 1,
						location: source.location,
					},
					target: {
						kind: "slot",
						location: emptyLocation(source.location.space),
						occupant: null,
					},
				});
			}),
		);

		expect(preview).toEqual({
			kind: DropItemResultKind.Reject,
		});
	});
});
