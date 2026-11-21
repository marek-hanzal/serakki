import { expect, it } from "vitest";

import { validateItemLineUidsFn } from "~studio/game-config-validation/fn/validateItemLineUidsFn";
import {
	createLine,
	createProducerItem,
	createRootSource,
	prepareRootSource,
} from "~test/game-config-validation/support/gameValidationTestSource";

const Uids = {
	sawmill: 101,
	plankLine: 601,
} as const;

it("rejects duplicate line UIDs within one owner at both authored rows", () => {
	const owner = createProducerItem({
		uid: Uids.sawmill,
		lines: [
			createLine({
				uid: Uids.plankLine,
			}),
			createLine({
				uid: Uids.plankLine,
			}),
		],
	});

	expect(
		validateItemLineUidsFn(
			prepareRootSource(
				createRootSource({
					items: {
						[owner.uid]: owner,
					},
				}),
			),
		),
	).toEqual([
		expect.objectContaining({
			ownerItemUid: owner.uid,
			lineUid: Uids.plankLine,
			paths: [
				[
					"items",
					String(owner.uid),
					"production",
					"lines",
					0,
					"uid",
				],
				[
					"items",
					String(owner.uid),
					"production",
					"lines",
					1,
					"uid",
				],
			],
		}),
	]);
});
