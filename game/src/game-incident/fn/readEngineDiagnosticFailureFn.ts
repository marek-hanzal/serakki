import { toDiagnosticValueResultFn } from "~/application-diagnostics/fn/toDiagnosticValueResultFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readGameDiagnosticRelatedItemsResultFn } from "~/game-incident/fn/readGameDiagnosticRelatedItemsResultFn";
import type { GameDiagnosticFailure } from "~/game-incident/type/GameDiagnosticFailure";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

/** Only immutable definitions are indexed; checkpoint bodies never become a second world. */
export const readEngineDiagnosticFailureFn = ({
	config,
	checkpoint,
	fatal,
	observedAt,
}: {
	readonly config: GameConfig;
	readonly checkpoint: CheckpointSchema.Type;
	readonly fatal: GameWorkerExecution.Snapshot["fatal"];
	readonly observedAt: string;
}): GameDiagnosticFailure | null => {
	if (fatal === null) return null;
	const definitions = new Map<
		number,
		{
			readonly item: ItemSchema.Type;
		}
	>();
	for (const item of checkpoint.state.items) {
		const definition = config.itemById.get(item.itemUid);
		if (definition !== undefined)
			definitions.set(item.id, {
				item: definition,
			});
	}
	const error = toDiagnosticValueResultFn(fatal.cause, 24 * 1024);
	const related = readGameDiagnosticRelatedItemsResultFn({
		config,
		runtimeItemsById: definitions,
		value: fatal.cause,
	});
	return {
		source: fatal.source,
		sequence: checkpoint.sequence,
		observedAt,
		error: error.value,
		errorTruncated: error.truncated,
		relatedItems: related.items,
		relatedItemsTruncated: related.truncated,
	};
};
