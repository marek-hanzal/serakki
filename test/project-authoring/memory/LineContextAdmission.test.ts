import { Effect } from "effect";
import { expect, it } from "vitest";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

const transport: DirectOutcomeSequenceSchema.Type = {
	type: "sequence",
	outcome: [
		{
			type: "item",
			subject: "self",
			placement: "drop",
			destination: {
				type: "inventory",
				spaceUid: "initial",
				owner: "interaction-target",
			},
		},
	],
};
const line = LineSchema.parse({
	uid: "transport",
	title: "Transport",
	input: [],
	outcome: transport,
});
const pool = [
	{
		...line,
		weight: 1,
	},
];

it.each([
	{
		name: "Production",
		fields: {
			production: {
				maxQueueSize: 1,
				lines: [
					{
						...line,
						runtimeMs: 100,
						ui: "default",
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
		name: "weighted Interval",
		fields: {
			interval: [
				{
					uid: "interval",
					intervalMs: 100,
					lines: pool,
				},
			],
		},
		path: [
			"interval",
			0,
			"lines",
			0,
			"outcome",
		],
	},
	{
		name: "Reaction",
		fields: {
			reactions: [
				{
					uid: "reaction",
					title: "Reaction",
					conditionUid: "condition:daytime",
					lines: pool,
				},
			],
		},
		path: [
			"reactions",
			0,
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
					uid: "interval",
					...transport,
					intervalMs: 100,
				},
			],
		},
		path: [
			"interval",
			0,
		],
	},
] satisfies {
	readonly name: string;
	readonly fields: Partial<ItemSchema.Type>;
	readonly path: readonly (string | number)[];
}[])(
	"rejects $name's missing interaction context before publishing an Item revision",
	async ({ fields, path }) => {
		const repository = await Effect.runPromise(
			createMemoryProjectRepositoryFx({
				projects: [],
			}),
		);
		const saved = await Effect.runPromise(
			repository.createProjectFx({
				...studioTestPayload,
				version: {
					major: 1,
					minor: 0,
				},
			}),
		);
		const item = ItemSchema.parse({
			...studioTestPayload.config.items.water,
			...fields,
		});
		const result = await Effect.runPromise(
			repository
				.upsertItemFx({
					projectId: saved.projectId,
					expectedRevision: saved.revision,
					item,
				})
				.pipe(Effect.result),
		);
		if (result._tag !== "Failure")
			throw new Error("Invalid context must reject the Item upsert.");
		expect(result.failure).toBeInstanceOf(ProjectRepositoryError);
		expect(result.failure.operation).toBe("upsert-item");
		expect(result.failure.diagnostics).toEqual([
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
				issueCode: "invalid-line-context",
				severity: "error",
				path: [
					"items",
					item.uid,
					...path,
					"outcome",
					0,
					"destination",
					"owner",
				],
			}),
		]);
		expect(await Effect.runPromise(repository.readProjectFx(saved.projectId))).toEqual(saved);
	},
);
