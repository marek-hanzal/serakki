import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import type { InputCapacityExceededIssueSchema } from "~/production-input/schema/InputCapacityExceededIssueSchema";
import type { InputLineMissingIssueSchema } from "~/production-input/schema/InputLineMissingIssueSchema";
import type { InputOwnerMissingIssueSchema } from "~/production-input/schema/InputOwnerMissingIssueSchema";
import type { InputSelectorMismatchIssueSchema } from "~/production-input/schema/InputSelectorMismatchIssueSchema";
import type { InputSlotInvalidIssueSchema } from "~/production-input/schema/InputSlotInvalidIssueSchema";
import type { InputLocationSchema } from "~/item-location/schema/InputLocationSchema";
import { isLineInputClosedFn } from "~/production-job/fn/isLineInputClosedFn";
import type { LineInputClosedIssueSchema } from "~/production-job/schema/LineInputClosedIssueSchema";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeValidationItems } from "~/game-runtime/type/RuntimeValidationItems";
import { indexRuntimeValidationItemsFn } from "~/game-runtime/fn/indexRuntimeValidationItemsFn";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";
import { TypeSchema } from "~/production-input/schema/TypeSchema";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";

export namespace checkRuntimeInputLocationsFn {
	export interface Props {
		runtime: RuntimeSchema.Type;
		readonly itemIndex?: RuntimeValidationItems;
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
export const checkRuntimeInputLocationsFn = ({
	runtime,
	itemIndex,
}: checkRuntimeInputLocationsFn.Props) => {
	const population =
		itemIndex?.runtime === runtime ? itemIndex : indexRuntimeValidationItemsFn(runtime);
	if (population.inputs.length === 0) return [];
	const ownerIssues: InputOwnerMissingIssueSchema.Type[] = [];
	const lineIssues: InputLineMissingIssueSchema.Type[] = [];
	const slotIssues: InputSlotInvalidIssueSchema.Type[] = [];
	const selectorIssues: InputSelectorMismatchIssueSchema.Type[] = [];
	const capacityIssues: InputCapacityExceededIssueSchema.Type[] = [];
	const closedIssues: LineInputClosedIssueSchema.Type[] = [];
	const itemsByLocation = new Map<
		string,
		[
			ValidInputItem,
			...ValidInputItem[],
		]
	>();

	for (const item of population.inputs) {
		const location = item.location;
		if (location.scope !== LocationScopeEnumSchema.enum.Input) continue;
		const owner = population.byId?.get(location.ownerItemId);
		if (owner === undefined) {
			ownerIssues.push({
				itemId: item.id,
				location,
				type: RuntimeCheckIssueEnumSchema.enum.InputOwnerMissing,
			});
			continue;
		}

		const line = readItemLineUseFn({
			item: owner.item,
			executionUid: location.executionUid,
		});
		if (line?.type !== "production") {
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
		// biome-ignore lint/plugin/review-if-heavy-block: Each preceding guard records its own diagnostic. Only validated roots may enter the slot count.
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
		if (storedQuantity > current.input.quantity) {
			capacityIssues.push({
				ownerItemId: current.location.ownerItemId,
				executionUid: current.location.executionUid,
				inputIndex: current.location.inputIndex,
				itemIds: items.map((candidate) => candidate.item.id),
				storedQuantity,
				requiredQuantity: current.input.quantity,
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
