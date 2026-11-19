import type { ZodType } from "zod";
import { Effect } from "effect";

/** Resolves the exact registry identity required by an MCP-facing schema. */
export const resolveSchemaIdFx = (schema: ZodType) =>
	Effect.sync(() => {
		const id = schema.meta()?.id;
		if (typeof id !== "string") throw new Error("MCP schema must define meta.id.");
		return id;
	});
