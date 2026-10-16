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
import { IdSchema } from "~/game-value/schema/IdSchema";

const diagnosticCollectionLimit = 100;
const relatedItemDepthLimit = 32;
const relatedItemEntryLimit = 10_000;

type RelatedItemIds = {
	readonly runtimeIds: Set<string>;
	readonly itemUids: Set<string>;
	remaining: number;
	truncated: boolean;
};

const readRelatedItemIdsFn = (
	value: unknown,
	result: RelatedItemIds,
	depth = 0,
	seen = new WeakSet<object>(),
) => {
	if (value === null || typeof value !== "object" || seen.has(value)) return;
	if (depth >= relatedItemDepthLimit || result.remaining === 0) {
		result.truncated = true;
		return;
	}
	seen.add(value);
	try {
		const readPropertyFn = (key: PropertyKey, identify: boolean, enumerableOnly = false) => {
			if (result.remaining === 0) {
				result.truncated = true;
				return false;
			}
			result.remaining -= 1;
			const descriptor = Object.getOwnPropertyDescriptor(value, key);
			if (descriptor === undefined) return true;
			if (typeof key !== "string" || (enumerableOnly && !descriptor.enumerable)) return true;
			if (!("value" in descriptor)) {
				result.truncated = true;
				return true;
			}
			const entry: unknown = descriptor.value;
			if (identify && typeof entry === "string") {
				const isRuntimeId = key === "itemId" || key.endsWith("ItemId");
				const isItemUid = key === "itemUid" || key.endsWith("ItemUid");
				if (isRuntimeId || isItemUid) {
					const identity = IdSchema.safeParse(entry);
					if (!identity.success) result.truncated = true;
					else if (isRuntimeId) result.runtimeIds.add(identity.data);
					else result.itemUids.add(identity.data);
				}
			}
			readRelatedItemIdsFn(entry, result, depth + 1, seen);
			return true;
		};
		// Error links are normally non-enumerable and precede custom fields. Reading
		// descriptors avoids executing unknown accessors while retaining complete IDs.
		if (value instanceof Error) readPropertyFn("cause", false);
		if (value instanceof AggregateError) readPropertyFn("errors", false);
		if (Array.isArray(value)) {
			const length: unknown = Object.getOwnPropertyDescriptor(value, "length")?.value;
			if (typeof length !== "number") {
				result.truncated = true;
				return;
			}
			for (let index = 0; index < length; index += 1) {
				if (!readPropertyFn(String(index), false)) break;
			}
			return;
		}
		for (const key of Reflect.ownKeys(value)) {
			if (!readPropertyFn(key, true, true)) break;
		}
	} catch {
		// Proxy reflection can fail too; diagnostic evidence must not replace fatal truth.
		result.truncated = true;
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
	const identities: RelatedItemIds = {
		runtimeIds: new Set<string>(),
		itemUids: new Set<string>(),
		remaining: relatedItemEntryLimit,
		truncated: false,
	};
	readRelatedItemIdsFn(value, identities);
	const references: GameDiagnosticItemReferenceSchema.Type[] = [];
	for (const runtimeItemId of identities.runtimeIds) {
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
	for (const itemUid of identities.itemUids) {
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
		truncated: identities.truncated,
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
