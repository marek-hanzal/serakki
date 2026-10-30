import { Effect } from "effect";
import { z } from "zod";
import { StudioToolAnnotations } from "~/authoring-mcp/constant/StudioToolAnnotations";
import { createCatalogInputSchemaFx } from "~/authoring-mcp/fx/createCatalogInputSchemaFx";
import type { StudioMcpConfigTools } from "~/authoring-mcp/type/StudioMcpConfigTools";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { IdSchema } from "~/game-value/schema/IdSchema";

const CollectionInputSchema = z
	.object({
		query: z.string().optional(),
		page: z.number().int().min(1).default(1),
		limit: z.number().int().min(1).max(100).default(25),
	})
	.strict()
	.meta({
		id: "urn:serakki:schema:mcp:condition-catalog-input",
	});

const ReadInputSchema = z
	.object({
		uid: IdSchema,
	})
	.strict()
	.meta({
		id: "urn:serakki:schema:mcp:condition-definition-input",
	});

/** Focused reads keep reusable boolean definitions separate from the complete Item catalogue. */
export const registerConditionToolsFx = Effect.fn("registerConditionToolsFx")(function* ({
	server,
	readProjectFx,
	runToolFn,
}: StudioMcpConfigTools) {
	for (const { name, field, label } of [
		{
			name: "ruleset",
			field: "ruleSets",
			label: "RuleSets",
		},
		{
			name: "condition",
			field: "conditions",
			label: "Conditions",
		},
		{
			name: "influence",
			field: "influences",
			label: "Influences",
		},
	] as const) {
		server.registerTool(
			`${name}_collection`,
			{
				annotations: StudioToolAnnotations.readOnly,
				description: `Find ${label} by UID/title and read the current revision. Read a complete definition with ${name}_read; replace the catalogue with revision-guarded edit_project.patch.${field}.`,
				inputSchema: yield* createCatalogInputSchemaFx(CollectionInputSchema),
			},
			async (input) =>
				runToolFn(
					readProjectFx().pipe(
						Effect.map((project) => {
							const entries = project.config[field];
							const matches = createFuzzySearchFn({
								candidates: entries.map((entry) => ({
									terms: [
										entry.uid,
										entry.title,
									],
									value: entry,
								})),
							})(input.query ?? "");
							const page = matches.slice(
								(input.page - 1) * input.limit,
								input.page * input.limit,
							);
							return [
								`Revision: ${project.revision}`,
								`${label}: ${entries.length}; matched: ${matches.length}; page: ${input.page}; returned: ${page.length}`,
								...page.map((entry) => `- ${entry.title} [${entry.uid}]`),
								...(input.page * input.limit < matches.length
									? [
											`Next page: ${input.page + 1}`,
										]
									: []),
							].join("\n");
						}),
					),
				),
		);
		server.registerTool(
			`${name}_read`,
			{
				annotations: StudioToolAnnotations.readOnly,
				description: `Read one complete ${name} by uid as JSON with the current project revision. These catalogues are authored independently; they are not yet bound to Lines.`,
				inputSchema: yield* createCatalogInputSchemaFx(ReadInputSchema),
			},
			async ({ uid }) =>
				runToolFn(
					Effect.gen(function* () {
						const project = yield* readProjectFx();
						const definition = project.config[field].find((entry) => entry.uid === uid);
						if (definition === undefined)
							return yield* Effect.fail(new Error(`${name} ${uid} does not exist.`));
						return JSON.stringify({
							revision: project.revision,
							[name]: definition,
						});
					}),
				),
		);
	}
}, Effect.uninterruptible);
