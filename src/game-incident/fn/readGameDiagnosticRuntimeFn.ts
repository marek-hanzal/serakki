import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { toDiagnosticValueFn } from "~/application-diagnostics/fn/toDiagnosticValueFn";
import { type GameConfig } from "~/game-config/type/GameConfig";
import { readGameDiagnosticItemIndexFn } from "~/game-incident/fn/readGameDiagnosticItemIndexFn";
import { readGameDiagnosticItemReferenceFn } from "~/game-incident/fn/readGameDiagnosticItemReferenceFn";
import { type GameDiagnosticRuntime } from "~/game-incident/type/GameDiagnosticRuntime";
import { type RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
export const readGameDiagnosticRuntimeFn = ({
	config,
	runtime,
}: {
	readonly config: GameConfig;
	readonly runtime: RuntimeSchema.Type;
}): GameDiagnosticRuntime => {
	const runtimeItemsById = readGameDiagnosticItemIndexFn([
		runtime,
	]);
	const readOwnerFn = (runtimeItemId: string) =>
		readGameDiagnosticItemReferenceFn({
			config,
			runtimeItemId,
			runtimeItemsById,
		});
	return {
		currentSpace: runtime.currentSpace,
		previousSpace: runtime.previousSpace,
		cheats: runtime.cheats,
		items: runtime.items.map((item) => ({
			item: readOwnerFn(item.id),
			...(item.schedule?.remainingDurationMs === undefined
				? {}
				: {
						remainingDurationMs: item.schedule?.remainingDurationMs,
					}),
			location: toDiagnosticValueFn(item.location),
		})),
		jobs: runtime.jobs.map((job) => ({
			jobId: job.id,
			lineUid: runtimeItemsById.get(job.ownerItemId)?.item.production?.lines.find(
				({ uid }) =>
					readItemLineUseUidFn({
						type: "production",
						uid,
					}) === job.executionUid,
			)?.line.uid,
			executionUid: job.executionUid,
			owner: readOwnerFn(job.ownerItemId),
			durationMs: job.durationMs,
			remainingMs: job.remainingMs,
		})),
		queue: runtime.jobQueue.map((request) => ({
			requestId: request.id,
			executionUid: request.executionUid,
			owner: readOwnerFn(request.ownerItemId),
		})),
		defaultProductions: Object.entries(runtime.defaultProductionByOwnerItemId)
			.sort(([left], [right]) => left.localeCompare(right))
			.map(([runtimeItemId, productionUid]) => ({
				owner: readOwnerFn(runtimeItemId),
				productionUid,
			})),
	};
};
