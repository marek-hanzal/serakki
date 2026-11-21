import type { z } from "zod";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

export const PlacementTestUids = {
	origin: 11,
	blocker: 12,
	log: 13,
	boardOnly: 14,
	permit: 17,
	home: 21,
	room7: 22,
	remote: 23,
	passive: 501,
} as const;
const U = PlacementTestUids;
export const placementTestConfig = createTestConfigFn({
	counters: [
		{
			uid: U.passive,
			title: "Passive payload",
		},
	],
	start: {
		timeOfDayMs: 43_200_000,
		currentSpaceUid: U.home,
		initialSpaceUids: [
			U.home,
		],
	},
	items: [
		{
			uid: U.origin,
		},
		{
			uid: U.blocker,
		},
		{
			uid: U.log,
			counters: [
				{
					uid: U.passive,
					min: 0,
					max: 10,
					initial: 7,
				},
			],
		},
		{
			uid: U.boardOnly,
		},
		{
			uid: U.permit,
		},
	],
	spaces: [
		U.home,
		U.room7,
		U.remote,
	].map((uid) => ({
		uid,
		width: 4,
		height: 1,
	})),
});
/** Runtime Space identity is supplied by the admitted fixture, never derived from an authored UID. */
export const boardLocation = (x: number, space: number) => ({
	space,
	position: {
		x,
		y: 0,
	},
});
export const configuredDrop = ({
	itemUid,
	placement,
	quantity,
}: {
	itemUid: number;
	placement: z.infer<typeof ItemOutcomeSchema>["placement"];
	quantity: number;
}) =>
	({
		subject: "item" as const,
		type: "item" as const,
		itemUid,
		placement,
		quantity: {
			min: quantity,
			max: quantity,
		},
	}) satisfies z.infer<typeof ItemOutcomeSchema>;
