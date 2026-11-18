import { type GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticItemReferenceSchema";
/** Formats the shortest exact identity used after a text section defines its item catalog. */
export const formatGameDiagnosticItemPointerTextFn = (
	reference: GameDiagnosticItemReferenceSchema.Type,
): string =>
	(reference.runtimeItemId === null ? undefined : String(reference.runtimeItemId)) ??
	(reference.definition === null
		? "unresolved-item"
		: `config-uid ${reference.definition.itemUid}`);
