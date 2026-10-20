import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const baseItem = ({ id }: { id: string }) => ({
	uid: id,

	title: id,
	description: id,
	ui: "default" as const,
	artwork: {
		scale: 0.8,
		default: [
			`artwork:${id}`,
		],
	},
});

const guaranteedOutput = ({
	itemId,
	placement = "drop",
	quantity = {
		min: 1,
		max: 1,
	},
}: {
	itemId: string;
	placement?: "drop" | "random";
	quantity?: {
		min: number;
		max: number;
	};
}) => [
	{
		rules: [],
		roll: [
			{
				type: "guaranteed" as const,
				outcome: [
					{
						type: "item" as const,
						itemUid: itemId,
						quantity,
						placement,
						rules: [],
					},
				],
			},
		],
	},
];

const expiryLineFn = (uid: string, outcome: ReturnType<typeof guaranteedOutput>) => ({
	uid,
	title: "Expiry",
	description: "Expiry",
	trigger: "item-termination",
	terminationCause: "expired" as const,
	runtimeMs: 0,
	input: [],
	outcome,
	rules: [],
});

export const createTemporaryLifetimeTestConfig = () =>
	GameConfigSchema.parse({
		resources: {
			hero: "hero",
		},
		meta: {
			runtime: "mini",
			id: "game:temporary-lifetime",
			title: "Temporary lifetime test",
			board: {
				width: 4,
				height: 1,
			},
		},
		start: {
			currentSpace: 0,
			spaces: [],
		},
		items: {
			blocker: {
				maxQueueSize: 1,
				lines: [],

				...baseItem({
					id: "blocker",
				}),
			},
			result: {
				maxQueueSize: 1,
				lines: [],

				...baseItem({
					id: "result",
				}),
			},
			temporaryPlain: {
				...baseItem({
					id: "temporaryPlain",
				}),

				lines: [],
				maxQueueSize: 1,
				lifetime: {
					enable: true,
					rules: [],
					durationMs: 600,
				},
			},
			temporaryOutput: {
				...baseItem({
					id: "temporaryOutput",
				}),

				lines: [
					expiryLineFn(
						"expiry:temporaryOutput",
						guaranteedOutput({
							itemId: "result",
						}),
					),
				],
				maxQueueSize: 1,
				lifetime: {
					enable: true,
					rules: [],
					durationMs: 600,
				},
			},
			temporaryRandomOutput: {
				...baseItem({
					id: "temporaryRandomOutput",
				}),

				lines: [
					expiryLineFn(
						"expiry:temporaryRandomOutput",
						guaranteedOutput({
							itemId: "result",
							placement: "random",
							quantity: {
								min: 2,
								max: 3,
							},
						}),
					),
				],
				maxQueueSize: 1,
				lifetime: {
					enable: true,
					rules: [],
					durationMs: 600,
				},
			},
			producer: {
				...baseItem({
					id: "producer",
				}),

				maxQueueSize: 1,
				lines: [
					{
						uid: "line:producer:temporary",
						title: "Temporary",
						description: "Produces one temporary item.",
						runtimeMs: 200,
						input: [],
						outcome: guaranteedOutput({
							itemId: "temporaryPlain",
						}),
						rules: [],
					},
				],
			},
		},
	});
