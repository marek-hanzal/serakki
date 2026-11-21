import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

export const ConditionalOutputUids = {
	blocker: 11,
	result: 12,
	temporaryPlain: 13,
	temporaryOutput: 14,
	producer: 15,
	home: 21,
	line: 101,
	plainPhase: 111,
	outputPhase: 112,
	outputBlocker: 1505,
	producerBlocker: 1605,
} as const;
const U = ConditionalOutputUids;

export type OutputPath = "expiry" | "line";

const dropFn = (itemUid: number, available?: number) => ({
	subject: "item" as const,
	type: "item" as const,
	itemUid,
	quantity: {
		min: 1,
		max: 1,
	},
	placement: "drop" as const,
	available,
});
const blockerPresentFn = (uid: number) => ({
	conditions: [
		{
			uid,
			title: "Blocker present",
			root: {
				type: "range" as const,
				min: 1,
				query: {
					distance: "far" as const,
					selector: {
						type: "item" as const,
						itemUid: U.blocker,
					},
				},
			},
		},
	],
});

/**
 * A plain temporary Item drops the blocker when it expires; a later expiry or Line output is
 * gated on that blocker being present.
 */
export const createConfig = (path: OutputPath, markerDuration: number) =>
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
				uid: U.blocker,
			},
			{
				uid: U.result,
			},
			{
				uid: U.temporaryPlain,
				interval: [
					{
						uid: U.plainPhase,
						intervalMs: markerDuration,
						type: "sequence",
						outcome: [
							{
								type: "remove",
							},
							dropFn(U.blocker),
						],
					},
				],
			},
			{
				uid: U.temporaryOutput,
				...blockerPresentFn(U.outputBlocker),
				interval: [
					{
						uid: U.outputPhase,
						intervalMs: 600,
						type: "sequence",
						outcome: [
							{
								type: "remove",
							},
							dropFn(U.result, U.outputBlocker),
						],
					},
				],
			},
			{
				uid: U.producer,
				ui: "production",
				...blockerPresentFn(U.producerBlocker),
				production: {
					lines: [
						{
							uid: U.line,
							title: "Produce",
							input: [],
							runtimeMs: 600,
							outcome: {
								type: "sequence",
								outcome:
									path === "line"
										? [
												dropFn(U.result, U.producerBlocker),
											]
										: [],
							},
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
				board: [
					{
						itemUid: U.temporaryPlain,
						x: 0,
						y: 0,
					},
					{
						itemUid: path === "expiry" ? U.temporaryOutput : U.producer,
						x: 1,
						y: 0,
					},
				],
			},
		],
	});
