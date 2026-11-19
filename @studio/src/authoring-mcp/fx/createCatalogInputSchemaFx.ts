import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import type { StandardSchemaV1, StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import type { z } from "zod";
import { Effect } from "effect";

const formatAdmissionResultFn = <Output>(
	result: StandardSchemaV1.Result<Output>,
): StandardSchemaV1.Result<Output> => {
	if (result.issues === undefined) return result;
	return {
		issues: result.issues.map(({ path = [], message }) => ({
			// The SDK otherwise flattens Standard Schema paths with dots.
			message: `${formatDiagnosticPathFn(path.map((segment) => (typeof segment === "object" ? segment.key : segment)))}: ${message}`,
		})),
	};
};

/** Publish catalog schemas and render canonical Zod failures before SDK text formatting. */
export const createCatalogInputSchemaFx = <Input, Output>(schema: z.ZodType<Output, Input>) =>
	Effect.sync((): StandardSchemaWithJSON<Input, Output> => {
		const standard = schema["~standard"];
		return {
			"~standard": {
				...standard,
				validate: (value, options) => {
					const result = standard.validate(value, options);
					return result instanceof Promise
						? result.then(formatAdmissionResultFn)
						: formatAdmissionResultFn(result);
				},
				jsonSchema: {
					...standard.jsonSchema,
					input: (options) =>
						standard.jsonSchema.input({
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
		};
	});
