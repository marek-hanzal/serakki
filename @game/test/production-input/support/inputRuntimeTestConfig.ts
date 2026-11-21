import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

export const InputTestUids = {
	workshop: 101,
	water: 102,
	stone: 103,
	home: 201,
	remote: 202,
	build: 601,
} as const;
const U = InputTestUids;

/** One workshop whose Build line consumes three far water; stone is an unrelated material. */
export const inputRuntimeTestConfig = createTestConfigFn({
	start: {
		timeOfDayMs: 43_200_000,
		currentSpaceUid: U.home,
		initialSpaceUids: [
			U.home,
		],
	},
	items: [
		{
			uid: U.workshop,
			ui: "production",
			production: {
				lines: [
					{
						uid: U.build,
						title: "Build",
						input: [
							{
								type: "materials",
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: U.water,
									},
								},
								quantity: 3,
							},
						],
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 1000,
					},
				],
			},
		},
		{
			uid: U.water,
		},
		{
			uid: U.stone,
		},
	],
	spaces: [
		U.home,
		U.remote,
	].map((uid) => ({
		uid,
		width: 5,
		height: 2,
	})),
});

/** A caller supplies the actual admitted runtime Space identity. */
export const workshopLocation = (space: number) => ({
	space,
	position: {
		x: 0,
		y: 0,
	},
});
export const sourceLocation = (x: number, space: number) => ({
	space,
	position: {
		x,
		y: 0,
	},
});
