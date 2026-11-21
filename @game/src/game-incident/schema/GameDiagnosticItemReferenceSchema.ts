import { z } from "zod";
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

const DefinitionReferenceSchema = z
	.object({
		itemUid: IdSchema,
		title: z.string(),
	})
	.strict();

export const GameDiagnosticItemReferenceSchema = z
	.object({
		runtimeItemId: RuntimeIdSchema.nullable(),
		definition: DefinitionReferenceSchema.nullable(),
	})
	.strict();

export type GameDiagnosticItemReferenceSchema = typeof GameDiagnosticItemReferenceSchema;

export namespace GameDiagnosticItemReferenceSchema {
	export type Type = z.infer<GameDiagnosticItemReferenceSchema>;
}
