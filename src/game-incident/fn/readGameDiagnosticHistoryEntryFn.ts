import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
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
		lineUid: runtimeItemsById.get(job.ownerItemId)?.item.production?.lines.find(
			({ uid }) =>
				readItemLineUseUidFn({
					type: "production",
					uid,
				}) === job.executionUid,
		)?.line.uid,
		executionUid: job.executionUid,
		owner: readGameDiagnosticItemReferenceFn({
			config,
			runtimeItemId: job.ownerItemId,
			runtimeItemsById,
		}),
	}));

const readQueueFn = (
	config: GameConfig,
	queue: RuntimeSchema.Type["jobQueue"],
	runtimeItemsById: ReadonlyMap<string, RuntimeItemSchema.Type>,
) =>
	queue.slice(0, GameDiagnosticCollectionLimit).map((request) => ({
		requestId: request.id,
		executionUid: request.executionUid,
		owner: readGameDiagnosticItemReferenceFn({
			config,
			runtimeItemId: request.ownerItemId,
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
	const currentQueueIds = new Set(runtime.jobQueue.map(({ id }) => id));
	const previousQueueIds = new Set(previous?.jobQueue.map(({ id }) => id));
	// Membership sees the complete snapshots; only emitted deltas resolve item identities.
	const jobsAdded =
		previous === null ? [] : runtime.jobs.filter(({ id }) => !previousJobIds.has(id));
	const jobsRemoved = previous?.jobs.filter(({ id }) => !currentJobIds.has(id)) ?? [];
	const queueAdded =
		previous === null ? [] : runtime.jobQueue.filter(({ id }) => !previousQueueIds.has(id));
	const queueRemoved = previous?.jobQueue.filter(({ id }) => !currentQueueIds.has(id)) ?? [];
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
	const deliveryItems = runtime.items.filter((item) => item.location.scope === "delivery");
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
	const deliveryResults = deliveryItems
		.slice(0, GameDiagnosticCollectionLimit)
		.flatMap((item) => {
			const location = item.location;
			if (location.scope !== "delivery") return [];
			const origin = toDiagnosticValueResultFn(location.origin);
			const endpoint = toDiagnosticValueResultFn(
				location.phase === "outbound" ? location.target : location.returnFrom,
			);
			return [
				{
					delivery: {
						item: readGameDiagnosticItemReferenceFn({
							config,
							runtimeItemId: item.id,
							runtimeItemsById,
						}),
						generation: location.generation,
						phase: location.phase,
						origin: origin.value,
						endpoint: endpoint.value,
					},
					truncated: origin.truncated || endpoint.truncated,
				},
			];
		});
	const eventResults = transition.events.slice(0, GameDiagnosticCollectionLimit).map((event) => {
		const { type, ...rawDetails } = event;
		const related = readGameDiagnosticRelatedItemsResultFn.withIndexFn({
			config,
			runtimeItemsById,
			value: event,
		});
		const details = toDiagnosticValueResultFn(
			// Loss audits retain the explicit owner/item roles even when identities resolve.
			type === "job:aborted" || type === "item:discarded"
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
			queueAdded,
			queueRemoved,
			defaultLineChanges,
			deliveryItems,
		].some((collection) => collection.length > GameDiagnosticCollectionLimit) ||
		eventResults.some((result) => result.truncated) ||
		deliveryResults.some((result) => result.truncated);
	return {
		sequence: transition.sequence,
		observedAt,
		elapsedSincePreviousMs,
		initial: previous === null,
		events: eventResults.map((result) => result.event),
		itemCount: transition.runtime.items.length,
		jobCount: transition.runtime.jobs.length,
		queueCount: transition.runtime.jobQueue.length,
		jobsAdded: readJobsFn(config, jobsAdded, runtimeItemsById),
		jobsRemoved: readJobsFn(config, jobsRemoved, runtimeItemsById),
		queueAdded: readQueueFn(config, queueAdded, runtimeItemsById),
		queueRemoved: readQueueFn(config, queueRemoved, runtimeItemsById),
		defaultProductionsChanged,
		deliveries: deliveryResults.map((result) => result.delivery),
		truncated,
	};
};
