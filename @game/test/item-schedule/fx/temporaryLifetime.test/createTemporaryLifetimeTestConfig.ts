import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

export const TemporaryTestUids = {
	temporaryPlain: 13,
	producer: 15,
	home: 21,
	plainPhase: 111,
	line: 101,
} as const;
const U = TemporaryTestUids;

/** A plain temporary Item and the Producer whose Line drops it. */
export const createTemporaryLifetimeTestConfig = (
	board: readonly [
		number,
		number,
	][],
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
				uid: U.temporaryPlain,
				interval: [
					{
						uid: U.plainPhase,
						intervalMs: 600,
						type: "sequence",
						outcome: [],
					},
				],
			},
			{
				uid: U.producer,
				ui: "production",
				production: {
					lines: [
						{
							uid: U.line,
							title: "Temporary",
							input: [],
							outcome: {
								type: "sequence",
								outcome: [
									{
										subject: "item",
										type: "item",
										itemUid: U.temporaryPlain,
										quantity: {
											min: 1,
											max: 1,
										},
										placement: "drop",
									},
								],
							},
							runtimeMs: 200,
							ui: "default",
						},
					],
				},
			},
		],
		spaces: [
			{
				uid: U.home,
				width: 4,
				height: 1,
				board: board.map(([itemUid, x]) => ({
					itemUid,
					x,
					y: 0,
				})),
			},
		],
	});
