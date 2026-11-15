import { match, P } from "ts-pattern";
import { type CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { type GameConfig } from "~/game-config/type/GameConfig";
import { readGameDiagnosticItemIndexFn } from "~/game-incident/fn/readGameDiagnosticItemIndexFn";
import { readGameDiagnosticItemReferenceFn } from "~/game-incident/fn/readGameDiagnosticItemReferenceFn";
import { type GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticItemReferenceSchema";
import { type RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameDiagnosticCollectionLimit } from "~/game-incident/constant/GameDiagnosticCollectionLimit";
const relatedItemDepthLimit = 32;

const relatedItemEntryLimit = 10_000;

type RelatedItemIds = {
	readonly runtimeIds: Set<number>;
	readonly itemUids: Set<number>;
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
			return match(descriptor)
				.with(
					{
						value: P.select(),
					},
					(selectedEntry) => {
						const entry: unknown = selectedEntry;
						if (identify && typeof entry === "number") {
							const isRuntimeId = key === "itemId" || key.endsWith("ItemId");
							const isItemUid = key === "itemUid" || key.endsWith("ItemUid");
							if (isRuntimeId || isItemUid) {
								const identity = (
									isRuntimeId ? RuntimeIdSchema : IdSchema
								).safeParse(entry);
								if (!identity.success) result.truncated = true;
								else if (isRuntimeId) result.runtimeIds.add(identity.data);
								else result.itemUids.add(identity.data);
							}
						}
						readRelatedItemIdsFn(entry, result, depth + 1, seen);
						return true;
					},
				)
				.otherwise(() => {
					result.truncated = true;
					return true;
				});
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

/** Standalone failures and Replay use the same call-local identity rules as history events. */
export function readGameDiagnosticRelatedItemsResultFn({
	config,
	transition,
	value,
}: {
	readonly config: GameConfig;
	readonly transition: CommittedTransitionSchema.Type;
	readonly value: unknown;
}) {
	return readGameDiagnosticRelatedItemsResultFn.withIndexFn({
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
}

export namespace readGameDiagnosticRelatedItemsResultFn {
	export const withIndexFn = ({
		config,
		runtimeItemsById,
		value,
	}: {
		readonly config: GameConfig;
		readonly runtimeItemsById: ReadonlyMap<number, RuntimeItemSchema.Type>;
		readonly value: unknown;
	}): {
		readonly items: GameDiagnosticItemReferenceSchema.Type[];
		readonly truncated: boolean;
	} => {
		const identities: RelatedItemIds = {
			runtimeIds: new Set<number>(),
			itemUids: new Set<number>(),
			remaining: relatedItemEntryLimit,
			truncated: false,
		};
		readRelatedItemIdsFn(value, identities);
		const references: GameDiagnosticItemReferenceSchema.Type[] = [];
		for (const runtimeItemId of identities.runtimeIds) {
			if (references.length === GameDiagnosticCollectionLimit) {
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
			if (references.length === GameDiagnosticCollectionLimit) {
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
}
