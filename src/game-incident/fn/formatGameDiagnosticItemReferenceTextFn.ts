import { type GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticItemReferenceSchema";
export const formatGameDiagnosticItemReferenceTextFn = (
	reference: GameDiagnosticItemReferenceSchema.Type,
): string => {
	const runtime =
		reference.runtimeItemId === null ? "" : ` · runtime-id ${reference.runtimeItemId}`;
	return reference.definition === null
		? `Config identity unavailable${runtime}`
		: `${reference.definition.title} · config-uid ${reference.definition.itemUid}${runtime}`;
};
