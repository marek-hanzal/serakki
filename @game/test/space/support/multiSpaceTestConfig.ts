import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

export const MultiSpaceTestUids = {
	log: 11,
	temporary: 16,
	home: 21,
	room3: 23,
	phase: 301,
} as const;
const U = MultiSpaceTestUids;

/** A temporary Item whose Interval replaces itself with a log in whichever Space it lives. */
export const multiSpaceTestConfig = createTestConfigFn({
	start: {
		timeOfDayMs: 43_200_000,
		currentSpaceUid: U.home,
		initialSpaceUids: [
			U.home,
		],
	},
	items: [
		{
			uid: U.log,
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
						{
							subject: "item",
							type: "item",
							itemUid: U.log,
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
						},
					],
				},
			],
		},
	],
	spaces: [
		U.home,
		U.room3,
	].map((uid) => ({
		uid,
		width: 3,
		height: 1,
	})),
});
