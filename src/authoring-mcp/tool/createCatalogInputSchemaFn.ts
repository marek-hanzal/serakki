import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import type { z } from "zod";

/** Catalog publication changes documentation only; the canonical Zod parser stays authoritative. */
export const createCatalogInputSchemaFn = <Input, Output>(
	schema: z.ZodType<Output, Input>,
): StandardSchemaWithJSON<Input, Output> => ({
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
});
