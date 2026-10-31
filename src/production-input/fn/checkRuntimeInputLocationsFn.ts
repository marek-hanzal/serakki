import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { resolveInputMaterialFn } from "~/production-input/fn/resolveInputMaterialFn";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import type { InputCapacityExceededIssueSchema } from "~/production-input/schema/InputCapacityExceededIssueSchema";
import type { InputLineMissingIssueSchema } from "~/production-input/schema/InputLineMissingIssueSchema";
import type { InputOwnerMissingIssueSchema } from "~/production-input/schema/InputOwnerMissingIssueSchema";
import type { InputSelectorMismatchIssueSchema } from "~/production-input/schema/InputSelectorMismatchIssueSchema";
import type { InputSlotInvalidIssueSchema } from "~/production-input/schema/InputSlotInvalidIssueSchema";
import type { InputLocationSchema } from "~/item-location/schema/InputLocationSchema";
import { isLineInputClosedFn } from "~/line-execution/fn/isLineInputClosedFn";
import type { LineInputClosedIssueSchema } from "~/line-execution/schema/LineInputClosedIssueSchema";
import { readItemLineExecutionFn } from "~/line-execution/fn/readItemLineExecutionFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import { TypeSchema } from "~/production-input/schema/TypeSchema";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";

export namespace checkRuntimeInputLocationsFn {
	export interface Props {
		runtime: RuntimeSchema.Type;
	}
}

interface LocatedInputItem {
	item: RuntimeItemSchema.Type;
	location: InputLocationSchema.Type;
}

interface ValidInputItem extends LocatedInputItem {
	input: MaterialSchema.Type;
}

/**
 * Reports every invalid input-buffer location and material-capacity invariant.
 *
 * Job-owned materials leave the input buffer entirely. Reserved live instances
 * relocate through existing-item placement; consumed roots survive only to completion.
 */
export const checkRuntimeInputLocationsFn = ({ runtime }: checkRuntimeInputLocationsFn.Props) => {
	const ownerIssues: InputOwnerMissingIssueSchema.Type[] = [];
	const lineIssues: InputLineMissingIssueSchema.Type[] = [];
	const slotIssues: InputSlotInvalidIssueSchema.Type[] = [];
	const selectorIssues: InputSelectorMismatchIssueSchema.Type[] = [];
	const capacityIssues: InputCapacityExceededIssueSchema.Type[] = [];
	const closedIssues: LineInputClosedIssueSchema.Type[] = [];
	const itemsById = new Map<IdSchema.Type, RuntimeItemSchema.Type>();
	const itemsByLocation = new Map<
		string,
		[
			ValidInputItem,
			...ValidInputItem[],
		]
	>();

	const locatedItems: LocatedInputItem[] = [];
	for (const item of runtime.items) {
		// Invalid duplicate IDs retain the same first-owner resolution as Array.find.
		if (!itemsById.has(item.id)) itemsById.set(item.id, item);
		if (item.location.scope !== LocationScopeEnumSchema.enum.Input) continue;
		locatedItems.push({
			item,
			location: item.location,
		});
	}

	for (const { item, location } of locatedItems) {
		const owner = itemsById.get(location.ownerItemId);
		if (owner === undefined) {
			ownerIssues.push({
				itemId: item.id,
				location,
				type: RuntimeCheckIssueEnumSchema.enum.InputOwnerMissing,
			});
			continue;
		}

		const line = readItemLineExecutionFn({
			item: owner.item,
			executionUid: location.executionUid,
		});
		if (line === undefined) {
			lineIssues.push({
				itemId: item.id,
				location,
				type: RuntimeCheckIssueEnumSchema.enum.InputLineMissing,
			});
			continue;
		}

		const input = line.input[location.inputIndex];
		if (input === undefined || input.type !== TypeSchema.enum.Materials) {
			slotIssues.push({
				itemId: item.id,
				location,
				type: RuntimeCheckIssueEnumSchema.enum.InputSlotInvalid,
			});
			continue;
		}

		const matches = matchesItemSelectorFn({
			item: item.item,
			selector: input.query.selector,
		});
		if (!matches) {
			selectorIssues.push({
				itemId: item.id,
				location,
				type: RuntimeCheckIssueEnumSchema.enum.InputSelectorMismatch,
			});
			continue;
		}

		const current = {
			input,
			item,
			location,
		};
		// Tuple encoding keeps exact IDs distinct even when they contain separators.
		const key = JSON.stringify([
			location.ownerItemId,
			location.executionUid,
			location.inputIndex,
		]);
		const items = itemsByLocation.get(key);
		if (items === undefined)
			itemsByLocation.set(key, [
				current,
			]);
		else items.push(current);
	}

	// Map insertion order retains each valid location's first occurrence in the snapshot.
	for (const items of itemsByLocation.values()) {
		const current = items[0];
		const storedQuantity = items.length;
		const closed = isLineInputClosedFn({
			ownerItemId: current.location.ownerItemId,
			executionUid: current.location.executionUid,
			runtime,
		});
		if (closed) {
			closedIssues.push({
				ownerItemId: current.location.ownerItemId,
				executionUid: current.location.executionUid,
				inputIndex: current.location.inputIndex,
				itemIds: items.map((candidate) => candidate.item.id),
				type: RuntimeCheckIssueEnumSchema.enum.LineInputClosed,
			});
		}
		const resolution = resolveInputMaterialFn({
			input: current.input,
			storedQuantity,
		});
		if (
			resolution.maxStoredQuantity !== undefined &&
			storedQuantity > resolution.maxStoredQuantity
		) {
			capacityIssues.push({
				ownerItemId: current.location.ownerItemId,
				executionUid: current.location.executionUid,
				inputIndex: current.location.inputIndex,
				itemIds: items.map((candidate) => candidate.item.id),
				storedQuantity,
				maxStoredQuantity: resolution.maxStoredQuantity,
				type: RuntimeCheckIssueEnumSchema.enum.InputCapacityExceeded,
			});
		}
	}

	return [
		...ownerIssues,
		...lineIssues,
		...slotIssues,
		...selectorIssues,
		...capacityIssues,
		...closedIssues,
	];
};
