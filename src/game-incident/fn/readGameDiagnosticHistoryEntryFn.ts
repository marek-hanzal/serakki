import { type CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { toDiagnosticValueResultFn } from "~/application-diagnostics/fn/toDiagnosticValueResultFn";
import { type GameConfig } from "~/game-config/type/GameConfig";
import { readGameDiagnosticItemIndexFn } from "~/game-incident/fn/readGameDiagnosticItemIndexFn";
import { readGameDiagnosticItemReferenceFn } from "~/game-incident/fn/readGameDiagnosticItemReferenceFn";
import { type GameDiagnosticHistoryEntrySchema } from "~/game-incident/schema/GameDiagnosticHistoryEntrySchema";
import { type RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { type RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { GameDiagnosticCollectionLimit } from "~/game-incident/constant/GameDiagnosticCollectionLimit";
import { readGameDiagnosticRelatedItemsResultFn } from "~/game-incident/fn/readGameDiagnosticRelatedItemsResultFn";
const omitResolvedItemIdsFn = (
	details: Readonly<Record<string, unknown>>,
	hasRelatedItems: boolean,
) =>
	hasRelatedItems
		? Object.fromEntries(
				Object.entries(details).filter(
					([key]) =>
						key !== "itemId" &&
						!key.endsWith("ItemId") &&
						key !== "itemUid" &&
						!key.endsWith("ItemUid"),
				),
			)
		: details;

const readJobsFn = (
	config: GameConfig,
	jobs: RuntimeSchema.Type["jobs"],
	runtimeItemsById: ReadonlyMap<string, RuntimeItemSchema.Type>,
) =>
	jobs.slice(0, GameDiagnosticCollectionLimit).map((job) => ({
		jobId: job.id,
		productionUid: job.productionUid,
		owner: readGameDiagnosticItemReferenceFn({
			config,
			runtimeItemId: job.ownerItemId,
			runtimeItemsById,
		}),
	}));

export const readGameDiagnosticHistoryEntryFn = ({
	config,
	elapsedSincePreviousMs,
	observedAt,
	transition,
}: {
	readonly config: GameConfig;
	readonly elapsedSincePreviousMs: number | null;
	readonly observedAt: string;
	readonly transition: CommittedTransitionSchema.Type;
}): GameDiagnosticHistoryEntrySchema.Type => {
	const runtime = transition.runtime;
	const previous = transition.previousRuntime;
	const currentJobIds = new Set(runtime.jobs.map(({ id }) => id));
	const previousJobIds = new Set(previous?.jobs.map(({ id }) => id));
	// Membership sees the complete snapshots; only emitted deltas resolve item identities.
	const jobsAdded =
		previous === null ? [] : runtime.jobs.filter(({ id }) => !previousJobIds.has(id));
	const jobsRemoved = previous?.jobs.filter(({ id }) => !currentJobIds.has(id)) ?? [];
	const previousDefaultProductions = previous?.defaultProductionByOwnerItemId ?? {};
	const defaultLineOwnerIds = new Set([
		...Object.keys(previousDefaultProductions),
		...Object.keys(runtime.defaultProductionByOwnerItemId),
	]);
	const defaultLineChanges = (previous === null ? [] : Array.from(defaultLineOwnerIds))
		.sort((left, right) => left.localeCompare(right))
		.flatMap((runtimeItemId) => {
			const previousProductionUid = previousDefaultProductions[runtimeItemId] ?? null;
			const productionUid = runtime.defaultProductionByOwnerItemId[runtimeItemId] ?? null;
			return previousProductionUid === productionUid
				? []
				: [
						{
							runtimeItemId,
							previousProductionUid,
							productionUid,
						},
					];
		});
	const runtimeItemsById = readGameDiagnosticItemIndexFn([
		runtime,
		...(previous === null
			? []
			: [
					previous,
				]),
	]);
	const defaultProductionsChanged = defaultLineChanges
		.slice(0, GameDiagnosticCollectionLimit)
		.map(({ runtimeItemId, previousProductionUid, productionUid }) => ({
			owner: readGameDiagnosticItemReferenceFn({
				config,
				runtimeItemId,
				runtimeItemsById,
			}),
			previousProductionUid,
			productionUid,
		}));
	const eventResults = transition.events.slice(0, GameDiagnosticCollectionLimit).map((event) => {
		const { type, ...rawDetails } = event;
		const related = readGameDiagnosticRelatedItemsResultFn.withIndexFn({
			config,
			runtimeItemsById,
			value: event,
		});
		const details = toDiagnosticValueResultFn(
			// Abort audits retain the explicit owner/item roles even when identities resolve.
			type === "job:aborted"
				? rawDetails
				: omitResolvedItemIdsFn(rawDetails, related.items.length > 0),
		);
		return {
			event: {
				type,
				details: details.value,
				relatedItems: related.items,
			},
			truncated: details.truncated || related.truncated,
		};
	});
	const truncated =
		[
			transition.events,
			jobsAdded,
			jobsRemoved,
			defaultLineChanges,
		].some((collection) => collection.length > GameDiagnosticCollectionLimit) ||
		eventResults.some((result) => result.truncated);
	return {
		sequence: transition.sequence,
		observedAt,
		elapsedSincePreviousMs,
		initial: previous === null,
		events: eventResults.map((result) => result.event),
		itemCount: transition.runtime.items.length,
		jobCount: transition.runtime.jobs.length,
		jobsAdded: readJobsFn(config, jobsAdded, runtimeItemsById),
		jobsRemoved: readJobsFn(config, jobsRemoved, runtimeItemsById),
		defaultProductionsChanged,
		truncated,
	};
};
