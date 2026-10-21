import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import type { z } from "zod";
import { Effect } from "effect";

/** Catalog publication changes documentation only; the canonical Zod parser stays authoritative. */
export const createCatalogInputSchemaFx = <Input, Output>(schema: z.ZodType<Output, Input>) =>
	Effect.sync(
		(): StandardSchemaWithJSON<Input, Output> => ({
			"~standard": {
				...schema["~standard"],
				jsonSchema: {
					...schema["~standard"].jsonSchema,
					input: (options) =>
						schema["~standard"].jsonSchema.input({
							...options,
							libraryOptions: {
								...options.libraryOptions,
								// Zod supplies fresh generated schema nodes, never literal defaults or property maps.
								override: ({
									jsonSchema,
									path,
								}: {
									readonly jsonSchema: z.core.JSONSchema.BaseSchema;
									readonly path: readonly (string | number)[];
								}) => {
									if (path.length > 0) {
										delete jsonSchema.title;
										delete jsonSchema.description;
									}
									delete jsonSchema.examples;
								},
							},
						}),
				},
			},
		}),
	);
