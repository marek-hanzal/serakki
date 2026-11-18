import { toDiagnosticValueFn } from "~/application-diagnostics/fn/toDiagnosticValueFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameDiagnosticRuntime } from "~/game-incident/type/GameDiagnosticRuntime";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";

/** Labels an explicit checkpoint without constructing a hydrated gameplay Runtime. */
export const readEngineDiagnosticRuntimeFn = ({
	config,
	checkpoint,
}: {
	readonly config: GameConfig;
	readonly checkpoint: CheckpointSchema.Type;
}): GameDiagnosticRuntime => {
	const state = checkpoint.state;
	const definitions = new Map(
		state.items.map((item) => [
			item.id,
			item.itemUid,
		]),
	);
	const referenceFn = (id: number) => {
		const uid = definitions.get(id);
		const item = uid === undefined ? undefined : config.itemById.get(uid);
		return {
			runtimeItemId: id,
			definition:
				item === undefined
					? null
					: {
							itemUid: item.uid,
							title: item.title,
						},
		};
	};
	return {
		currentSpace: state.currentSpace,
		previousSpace: state.previousSpace,
		cheats: state.cheats,
		items: state.items.map((item) => ({
			item: referenceFn(item.id),
			schedule: item.schedule,
			location: toDiagnosticValueFn(item.location),
		})),
		jobs: state.jobs.map((job) => ({
			jobId: job.id,
			productionUid: job.productionUid,
			owner: referenceFn(job.ownerItemId),
			durationMs: job.durationMs,
			remainingMs: job.remainingMs,
		})),
	};
};
