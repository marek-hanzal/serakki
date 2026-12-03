import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameSourceProvenance } from "~studio/game-config-diagnostic/type/GameSourceProvenance";
import type { GameDiagnosticsSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";

import { readReachableItemUidsFn } from "./readReachableItemUidsFn";

/** Every Item and Group UID inside one authored value. Completed config spells them only as itemUid and groupUid; a reference under another key must be read here too, or its target turns dangling. */
const readReferencedUidsFn = (value: unknown) => {
	const itemUids = new Set<IdSchema.Type>();
	const groupUids = new Set<IdSchema.Type>();
	const visitFn = (entry: unknown): void => {
		if (Array.isArray(entry)) {
			for (const child of entry) visitFn(child);
			return;
		}
		if (entry === null || typeof entry !== "object") return;
		for (const [key, child] of Object.entries(entry)) {
			if (key === "itemUid" && typeof child === "number") itemUids.add(child);
			else if (key === "groupUid" && typeof child === "number") groupUids.add(child);
			else visitFn(child);
		}
	};
	visitFn(value);
	return {
		itemUids,
		groupUids,
	};
};

const readRelatedItemUidsFn = (config: GameConfig) => {
	const related = new Set<IdSchema.Type>();
	const groupReferrers = new Map<IdSchema.Type, Set<IdSchema.Type>>();
	for (const space of config.spaces) for (const { itemUid } of space.board) related.add(itemUid);
	for (const [ownerUid, owner] of config.itemById) {
		if (
			(owner.production?.lines.length ?? 0) > 0 ||
			owner.interval !== undefined ||
			owner.interactions !== undefined
		)
			related.add(ownerUid);
		const { itemUids, groupUids } = readReferencedUidsFn(owner);
		for (const itemUid of itemUids) if (itemUid !== ownerUid) related.add(itemUid);
		for (const groupUid of groupUids)
			groupReferrers.set(groupUid, (groupReferrers.get(groupUid) ?? new Set()).add(ownerUid));
	}
	for (const [itemUid, item] of config.itemById)
		for (const groupUid of item.groups ?? [])
			for (const referrerUid of groupReferrers.get(groupUid) ?? [])
				if (referrerUid !== itemUid) related.add(itemUid);
	return related;
};

export namespace validateItemReachabilityFn {
	export interface Props {
		readonly config: GameConfig;
		readonly provenance: GameSourceProvenance;
		readonly globalSpaceUids: readonly IdSchema.Type[];
	}
}

/**
 * Advisory Item warnings derived from authored config alone, never from runtime state.
 *
 * `item:unreachable`: the Item is outside {@link readReachableItemUidsFn}, so it never appears from the start.
 *
 * `item:dangling`: the Item has no authored relationship. No Space Board places it, no other Item
 * references it by UID (Outcomes, inputs, selectors, Rules, Order) or through one of its Groups, and
 * it owns no Line, Interval or interaction. Any selectors and Group membership alone do not relate.
 * A dangling Item reports only `item:dangling`.
 */
export const validateItemReachabilityFn = ({
	config,
	provenance,
	globalSpaceUids,
}: validateItemReachabilityFn.Props): GameDiagnosticsSchema.Type => {
	const reachable = readReachableItemUidsFn(config, globalSpaceUids);
	const related = readRelatedItemUidsFn(config);
	const diagnostics: GameDiagnosticsSchema.Type = [];
	for (const itemUid of config.itemById.keys()) {
		if (related.has(itemUid) && reachable.has(itemUid)) continue;
		const dangling = !related.has(itemUid);
		diagnostics.push({
			code: dangling
				? DiagnosticCodeEnumSchema.enum.ItemDangling
				: DiagnosticCodeEnumSchema.enum.ItemUnreachable,
			severity: DiagnosticSeverityEnumSchema.enum.Warning,
			path: [
				"items",
				String(itemUid),
			],
			source: provenance.itemSourceById.get(itemUid),
			message: dangling
				? `Item ${itemUid} has no authored relationship: nothing places, produces or selects it and it owns no Line, Interval or interaction.`
				: `Item ${itemUid} never appears from the start: no reachable Space Board or runnable Line, Interval or interaction places or produces it.`,
			itemUid,
		});
	}
	return diagnostics;
};
