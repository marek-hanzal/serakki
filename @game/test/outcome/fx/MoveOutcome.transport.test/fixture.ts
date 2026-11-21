import type { z } from "zod";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";

export const TransportTestUids = {
	owner: 1,
	reward: 2,
	portal: 3,
	blocker: 4,
	remote: 33,
	initial: 35,
	room9: 38,
	room: 41,
	run: 81,
	transport: 601,
} as const;
const T = TransportTestUids;

/** The owner's 100 ms Line Moves it into the portal, which transports it to `space`. */
export const createConfigFn = (
	space: z.infer<typeof SpaceDestinationSchema> = {
		type: "space",
		spaceUid: T.remote,
	},
	width = 3,
) =>
	createTestConfigFn({
		items: [
			{
				uid: T.owner,
				production: {
					lines: [
						{
							uid: T.run,
							title: "Run",
							input: [],
							outcome: tableFn([
								{
									type: "move",
								},
							]),
							runtimeMs: 100,
							ui: "default",
						},
					],
				},
			},
			{
				uid: T.reward,
			},
			{
				uid: T.portal,
				interactions: [
					{
						uid: T.transport,
						on: "receive",
						selector: {
							type: "any",
						},
						dragged: tableFn([
							{
								type: "item",
								subject: "self",
								placement: "drop",
								destination:
									typeof space === "object" && space.type === "inventory"
										? {
												...space,
												owner: "interaction-target" as const,
											}
										: space,
							},
						]),
					},
				],
			},
		],
		spaces: [
			...[
				T.initial,
				T.remote,
				T.room9,
			].map((uid) => ({
				uid,
				width,
				height: 1,
			})),
			{
				uid: T.room,
				width: 2,
				height: 1,
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: T.initial,
			initialSpaceUids: [
				T.initial,
			],
		},
	});
