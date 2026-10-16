import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { toDiagnosticValueResultFn } from "~/application-diagnostics/fn/toDiagnosticValueFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import {
	readGameDiagnosticItemIndexFn,
	readGameDiagnosticItemReferenceFn,
} from "~/game-incident/fn/readGameDiagnosticItemReferenceFn";
import type { GameDiagnosticHistoryEntrySchema } from "~/game-incident/schema/GameDiagnosticHistorySchema";
import type { GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticReferenceSchema";

import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

const diagnosticCollectionLimit = 100;

const readRuntimeItemIdsFn = (value: unknown, ids: Set<string>, seen = new WeakSet<object>()) => {
	if (value === null || typeof value !== "object" || seen.has(value)) return;
	seen.add(value);
	if (value instanceof Error && "cause" in value) {
		readRuntimeItemIdsFn(value.cause, ids, seen);
	}
	if (value instanceof AggregateError) {
		for (const error of value.errors) readRuntimeItemIdsFn(error, ids, seen);
	}
	if (Array.isArray(value)) {
		for (const entry of value) readRuntimeItemIdsFn(entry, ids, seen);
		return;
	}
	for (const [key, entry] of Object.entries(value)) {
		if (typeof entry === "string" && (key === "itemId" || key.endsWith("ItemId"))) {
			ids.add(entry);
		}
		readRuntimeItemIdsFn(entry, ids, seen);
	}
};

const readItemUidsFn = (value: unknown, ids: Set<string>, seen = new WeakSet<object>()) => {
	if (value === null || typeof value !== "object" || seen.has(value)) return;
	seen.add(value);
	if (value instanceof Error && "cause" in value) {
		readItemUidsFn(value.cause, ids, seen);
	}
	if (value instanceof AggregateError) {
		for (const error of value.errors) readItemUidsFn(error, ids, seen);
	}
	if (Array.isArray(value)) {
		for (const entry of value) readItemUidsFn(entry, ids, seen);
		return;
	}
	for (const [key, entry] of Object.entries(value)) {
		if (typeof entry === "string" && (key === "itemUid" || key.endsWith("ItemUid"))) {
			ids.add(entry);
		}
		readItemUidsFn(entry, ids, seen);
	}
};

const readRelatedItemsResultFn = ({
	config,
	runtimeItemsById,
	value,
}: {
	readonly config: GameConfig;
	readonly runtimeItemsById: ReadonlyMap<string, RuntimeItemSchema.Type>;
	readonly value: unknown;
}): {
	readonly items: GameDiagnosticItemReferenceSchema.Type[];
	readonly truncated: boolean;
} => {
	const runtimeIds = new Set<string>();
	const itemUids = new Set<string>();
	readRuntimeItemIdsFn(value, runtimeIds);
	readItemUidsFn(value, itemUids);
	const references: GameDiagnosticItemReferenceSchema.Type[] = [];
	for (const runtimeItemId of runtimeIds) {
		if (references.length === diagnosticCollectionLimit) {
			return {
				items: references,
				truncated: true,
			};
		}
		references.push(
			readGameDiagnosticItemReferenceFn({
				config,
				runtimeItemId,
				runtimeItemsById,
			}),
		);
	}
	const referencedDefinitions = new Set(
		references.flatMap(({ definition }) =>
			definition === null
				? []
				: [
						definition.itemUid,
					],
		),
	);
	for (const itemUid of itemUids) {
		if (referencedDefinitions.has(itemUid)) continue;
		if (references.length === diagnosticCollectionLimit) {
			return {
				items: references,
				truncated: true,
			};
		}
		references.push(
			readGameDiagnosticItemReferenceFn({
				config,
				itemUid,
				runtimeItemId: null,
				runtimeItemsById,
			}),
		);
	}
	return {
		items: references,
		truncated: false,
	};
};

/** Standalone failures and Replay use the same call-local identity rules as history events. */
export const readGameDiagnosticRelatedItemsResultFn = ({
	config,
	transition,
	value,
}: {
	readonly config: GameConfig;
	readonly transition: CommittedTransitionSchema.Type;
	readonly value: unknown;
}) =>
	readRelatedItemsResultFn({
		config,
		runtimeItemsById: readGameDiagnosticItemIndexFn([
			transition.runtime,
			...(transition.previousRuntime === null
				? []
				: [
						transition.previousRuntime,
					]),
		]),
		value,
	});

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
	jobs.slice(0, diagnosticCollectionLimit).map((job) => ({
		jobId: job.id,
		lineUid: job.lineUid,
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
	queue.slice(0, diagnosticCollectionLimit).map((request) => ({
		requestId: request.id,
		lineUid: request.lineUid,
		owner: readGameDiagnosticItemReferenceFn({
			config,
			runtimeItemId: request.ownerItemId,
			runtimeItemsById,
		}),
	}));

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
		jobs: transition.runtime.jobs.map(({ id, lineUid, ownerItemId }) => ({
			id,
			lineUid,
			ownerItemId,
		})),
		queue: transition.runtime.jobQueue,
		defaultLines: Object.entries(transition.runtime.defaultLineByOwnerItemId).sort(
			([left], [right]) => left.localeCompare(right),
		),
	});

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
	const previousDefaultLines = previous?.defaultLineByOwnerItemId ?? {};
	const defaultLineOwnerIds = new Set([
		...Object.keys(previousDefaultLines),
		...Object.keys(runtime.defaultLineByOwnerItemId),
	]);
	const defaultLineChanges = (previous === null ? [] : Array.from(defaultLineOwnerIds))
		.sort((left, right) => left.localeCompare(right))
		.flatMap((runtimeItemId) => {
			const previousLineUid = previousDefaultLines[runtimeItemId] ?? null;
			const lineUid = runtime.defaultLineByOwnerItemId[runtimeItemId] ?? null;
			return previousLineUid === lineUid
				? []
				: [
						{
							runtimeItemId,
							previousLineUid,
							lineUid,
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
	const defaultLinesChanged = defaultLineChanges
		.slice(0, diagnosticCollectionLimit)
		.map(({ runtimeItemId, previousLineUid, lineUid }) => ({
			owner: readGameDiagnosticItemReferenceFn({
				config,
				runtimeItemId,
				runtimeItemsById,
			}),
			previousLineUid,
			lineUid,
		}));
	const deliveryResults = deliveryItems.slice(0, diagnosticCollectionLimit).flatMap((item) => {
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
	const eventResults = transition.events.slice(0, diagnosticCollectionLimit).map((event) => {
		const { type, ...rawDetails } = event;
		const related = readRelatedItemsResultFn({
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
		].some((collection) => collection.length > diagnosticCollectionLimit) ||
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
		defaultLinesChanged,
		deliveries: deliveryResults.map((result) => result.delivery),
		truncated,
	};
};
