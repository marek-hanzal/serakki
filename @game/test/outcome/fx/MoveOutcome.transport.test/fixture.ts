import type { z } from "zod";
export const TransportTestUids = {
	portal: 3,
	blocker: 4,
	room: 41,
	transport: 601,
} as const;
import { SettlementTestUids as S } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { match } from "ts-pattern";
import { configFn, tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";

export const createConfigFn = (
	space: z.infer<typeof SpaceDestinationSchema> = {
		type: "space",
		spaceUid: S.remote,
	},
	width = 3,
) => {
	const base = configFn(
		tableFn([
			{
				type: "move",
			},
		]),
		width,
	);
	return GameConfigSchema.parse({
		...base,
		start: {
			time: 720,
			currentSpaceUid: S.initial,
			initialSpaceUids: [
				S.initial,
			],
		},
		items: {
			...base.items,
			[S.owner]: {
				...base.items[S.owner],

				production: {
					lines: [
						{
							...base.items[S.owner].production!.lines[0]!,
							uid: base.items[S.owner].production!.lines[0]!.uid,
							runtimeMs: 100,
							ui: "default",
						},
					],
				},
			},
			[TransportTestUids.portal]: {
				...base.items[S.reward],
				uid: TransportTestUids.portal,
				conditions: [],
				title: "Portal",
				interactions: [
					{
						uid: TransportTestUids.transport,
						on: "receive" as const,
						selector: {
							type: "any",
						},
						dragged: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "item",
													subject: "self",
													placement: "drop",
													destination: match(space)
														.with(
															{
																type: "inventory",
															},
															(inventory) => ({
																...inventory,
																owner: "interaction-target" as const,
															}),
														)
														.otherwise(() => space),
												},
											],
										},
									],
								},
							],
						},
					},
				],
			},
		},
		spaces: [
			...base.spaces.filter(
				(space) => space.uid !== TransportTestUids.room && space.uid !== S.initial,
			),
			{
				atmosphereUid: S.atmosphere,
				uid: TransportTestUids.room,
				title: "Room",
				width: 2,
				height: 1,
				board: [],
			},
			{
				atmosphereUid: S.atmosphere,
				uid: S.initial,
				title: "Initial",
				width,
				height: 1,
				board: [],
			},
		],
	});
};
