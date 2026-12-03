import { expect, it } from "vitest";

import { prepareGameSourceProvenanceFn } from "~studio/game-config-diagnostic/fn/prepareGameSourceProvenanceFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { validateItemReachabilityFn } from "~studio/game-config-validation/fn/validateItemReachabilityFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import {
	createLine,
	createOutput,
	createRootSource,
	createSimpleItem,
	ValidationTestUids,
} from "~test/game-config-validation/support/gameValidationTestSource";

const Uids = {
	workshop: 601,
	plank: 602,
	ore: 603,
	ingot: 604,
	orphan: 605,
} as const;

it("follows placement and runnable production, and reports an orphan only as dangling", () => {
	const workshop = ItemSchema.parse({
		...createSimpleItem({
			uid: Uids.workshop,
		}),
		ui: "production",
		production: {
			lines: [
				createLine({
					uid: 701,
					outcome: createOutput([
						{
							itemUid: Uids.plank,
						},
					]),
				}),
				createLine({
					uid: 702,
					input: [
						{
							type: "materials",
							query: {
								selector: {
									type: "item",
									itemUid: Uids.ore,
								},
								distance: "far",
							},
							quantity: 1,
						},
					],
					outcome: createOutput([
						{
							itemUid: Uids.ingot,
						},
					]),
				}),
			],
		},
	});
	const { value } = createRootSource({
		items: Object.fromEntries(
			[
				workshop,
				...[
					Uids.plank,
					Uids.ore,
					Uids.ingot,
					Uids.orphan,
				].map((uid) =>
					createSimpleItem({
						uid,
					}),
				),
			].map((item) => [
				item.uid,
				item,
			]),
		),
		spaces: [
			{
				atmosphereUid: ValidationTestUids.defaultAtmosphere,
				mask: [],
				uid: ValidationTestUids.initialSpace,
				title: "Initial",
				width: 3,
				height: 3,
				board: [
					{
						x: 0,
						y: 0,
						itemUid: Uids.workshop,
					},
				],
			},
		],
	});

	const diagnostics = validateItemReachabilityFn({
		config: prepareGameConfigFn(value),
		globalSpaceUids: [
			value.start.currentSpaceUid,
		],
		provenance: prepareGameSourceProvenanceFn({
			items: {},
		}),
	});

	// Ore is selected but never placed or produced, so the Line it gates cannot yield an Ingot.
	expect(
		diagnostics.map((diagnostic) => [
			diagnostic.code,
			diagnostic.path,
		]),
	).toEqual([
		[
			"item:unreachable",
			[
				"items",
				String(Uids.ore),
			],
		],
		[
			"item:unreachable",
			[
				"items",
				String(Uids.ingot),
			],
		],
		[
			"item:dangling",
			[
				"items",
				String(Uids.orphan),
			],
		],
	]);
});
