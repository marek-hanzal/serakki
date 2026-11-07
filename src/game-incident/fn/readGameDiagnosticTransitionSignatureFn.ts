import { type CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
export const readGameDiagnosticTransitionSignatureFn = (
	transition: CommittedTransitionSchema.Type,
) =>
	JSON.stringify({
		jobs: transition.runtime.jobs.map(({ id, productionUid, ownerItemId }) => ({
			id,
			productionUid,
			ownerItemId,
		})),
		queue: transition.runtime.jobQueue,
		defaultProductions: Object.entries(transition.runtime.defaultProductionByOwnerItemId).sort(
			([left], [right]) => left.localeCompare(right),
		),
	});
