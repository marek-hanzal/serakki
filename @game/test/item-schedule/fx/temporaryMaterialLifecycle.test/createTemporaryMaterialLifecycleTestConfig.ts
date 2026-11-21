import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

export const TemporaryMaterialTestUids = {
	owner: 11,
	temporary: 12,
	residue: 13,
	product: 14,
	blocker: 15,
	home: 22,
	line: 101,
	phase: 111,
	buffer: 201,
} as const;
const U = TemporaryMaterialTestUids;

const dropFn = (itemUid: number, quantity = 1) => ({
	type: "item" as const,
	subject: "item" as const,
	itemUid,
	quantity: {
		min: quantity,
		max: quantity,
	},
	placement: "drop" as const,
});

/** An Owner whose Line pays one temporary material that expires into `residueQuantity` residue. */
export const createTemporaryMaterialLifecycleTestConfig = (
	board: readonly [
		number,
		number,
	][],
	residueQuantity = 1,
) =>
	createTestConfigFn({
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.home,
			initialSpaceUids: [
				U.home,
			],
		},
		items: [
			{
				uid: U.owner,
				ui: "production",
				production: {
					lines: [
						{
							uid: U.line,
							title: "Temporary material",
							input: [
								{
									type: "materials",
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: U.temporary,
										},
									},
									quantity: 1,
								},
							],
							outcome: {
								type: "sequence",
								outcome: [
									dropFn(U.product),
								],
							},
							runtimeMs: 1_000,
							ui: "default",
						},
					],
				},
			},
			{
				uid: U.temporary,
				interval: [
					{
						uid: U.phase,
						intervalMs: 600,
						type: "sequence",
						outcome: [
							{
								type: "remove",
							},
							dropFn(U.residue, residueQuantity),
						],
					},
				],
			},
			{
				uid: U.residue,
			},
			{
				uid: U.product,
			},
			{
				uid: U.blocker,
			},
		],
		spaces: [
			{
				uid: U.home,
				width: 3,
				height: 1,
				board: board.map(([itemUid, x]) => ({
					itemUid,
					x,
					y: 0,
				})),
			},
		],
	});
