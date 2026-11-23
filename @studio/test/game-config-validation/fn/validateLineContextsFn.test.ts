import { expect, it } from "vitest";

import { validateLineContextsFn } from "~studio/game-config-validation/fn/validateLineContextsFn";
import {
	createRootSource,
	createSimpleItem,
	prepareRootSource,
	ValidationTestUids,
} from "~test/game-config-validation/support/gameValidationTestSource";

const Uids = {
	water: 101,
	interaction: 801,
} as const;

it("rejects Target-branch Self entering its own Inventory while admitting Dragged transport", () => {
	const transport = {
		type: "sequence",
		outcome: [
			{
				type: "item",
				subject: "self",
				placement: "drop",
				destination: {
					type: "inventory",
					owner: "interaction-target",
					spaceUid: ValidationTestUids.initialSpace,
				},
			},
		],
	};
	const contexts = validateLineContextsFn(
		prepareRootSource(
			createRootSource({
				items: {
					[Uids.water]: {
						...createSimpleItem({
							uid: Uids.water,
						}),
						interactions: [
							{
								uid: Uids.interaction,
								on: "apply",
								selector: {
									type: "item",
									itemUid: Uids.water,
								},
								dragged: transport,
								receiver: transport,
							},
						],
					},
				},
			}),
		),
	);
	expect(contexts).toEqual([
		expect.objectContaining({
			issueCode: "invalid-line-context",
			path: [
				"items",
				String(Uids.water),
				"interactions",
				0,
				"receiver",
				"outcome",
				0,
				"destination",
				"owner",
			],
		}),
	]);
});

it.each([
	{
		name: "Production",
		fields: {
			production: {
				lines: [
					{
						uid: 2001,
						title: "Transport",
						runtimeMs: 100,
						ui: "default",
						input: [],
						outcome: {
							type: "sequence",
							outcome: [
								{
									type: "item",
									subject: "self",
									placement: "drop",
									destination: {
										type: "inventory",
										owner: "interaction-target",
										spaceUid: ValidationTestUids.initialSpace,
									},
								},
							],
						},
					},
				],
			},
		},
		path: [
			"production",
			"lines",
			0,
			"outcome",
		],
	},
	{
		name: "direct Interval",
		fields: {
			interval: [
				{
					uid: 2002,
					intervalMs: 100,
					type: "sequence",
					outcome: [
						{
							type: "item",
							subject: "self",
							placement: "drop",
							destination: {
								type: "inventory",
								owner: "interaction-target",
								spaceUid: ValidationTestUids.initialSpace,
							},
						},
					],
				},
			],
		},
		path: [
			"interval",
			0,
		],
	},
])(
	"rejects $name sending Self to an interaction target it has no interaction for",
	({ fields, path }) => {
		expect(
			validateLineContextsFn(
				prepareRootSource(
					createRootSource({
						items: {
							[Uids.water]: {
								...createSimpleItem({
									uid: Uids.water,
								}),
								...fields,
							},
						},
					}),
				),
			),
		).toEqual([
			expect.objectContaining({
				issueCode: "invalid-line-context",
				path: [
					"items",
					String(Uids.water),
					...path,
					"outcome",
					0,
					"destination",
					"owner",
				],
			}),
		]);
	},
);
