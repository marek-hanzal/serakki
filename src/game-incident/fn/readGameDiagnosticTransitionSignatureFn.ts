import { type CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
export const readGameDiagnosticTransitionSignatureFn = (
	transition: CommittedTransitionSchema.Type,
) =>
	JSON.stringify({
		deliveries: transition.runtime.items.flatMap((item) =>
			item.location.scope === "delivery"
				? [
						{
							itemId: item.id,
							generation: item.location.generation,
							phase: item.location.phase,
							origin: item.location.origin,
							endpoint:
								item.location.phase === "outbound"
									? item.location.target
									: item.location.returnFrom,
						},
					]
				: [],
		),
		jobs: transition.runtime.jobs.map(({ id, lineUid, executionUid, ownerItemId }) => ({
			id,
			lineUid,
			executionUid,
			ownerItemId,
		})),
		queue: transition.runtime.jobQueue,
		defaultProductions: Object.entries(transition.runtime.defaultProductionByOwnerItemId).sort(
			([left], [right]) => left.localeCompare(right),
		),
	});
