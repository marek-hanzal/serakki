import { Option } from "effect";

import type { DeliveryTargetIssueSchema } from "~/production-delivery/schema/DeliveryTargetIssueSchema";
import { DeliveryTargetIssueReasonEnumSchema } from "~/production-delivery/schema/DeliveryTargetIssueReasonEnumSchema";
import { TypeSchema } from "~/production-input/schema/TypeSchema";
import { isLineInputClosedFn } from "~/production-job/fn/isLineInputClosedFn";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { narrowDeliveryRuntimeItemFn } from "~/game-runtime/fn/narrowDeliveryRuntimeItemFn";
import type { RuntimeValidationItems } from "~/game-runtime/type/RuntimeValidationItems";
import { indexRuntimeValidationItemsFn } from "~/game-runtime/fn/indexRuntimeValidationItemsFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { LineInputDeliveryTargetSchema } from "~/production-delivery/schema/LineInputDeliveryTargetSchema";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";

export namespace checkRuntimeDeliveriesFn {
	export interface Props {
		readonly runtime: RuntimeSchema.Type;
		readonly itemIndex?: RuntimeValidationItems;
	}
}

interface ValidClaims {
	readonly target: LineInputDeliveryTargetSchema.Type;
	readonly input: MaterialSchema.Type;
	readonly itemIds: IdSchema.Type[];
}

// Tuple encoding preserves exact IDs even when they contain separators.
const readInputSlotKeyFn = (
	target: Pick<LineInputDeliveryTargetSchema.Type, "ownerItemId" | "executionUid" | "inputIndex">,
) =>
	JSON.stringify([
		target.ownerItemId,
		target.executionUid,
		target.inputIndex,
	]);

/** Reports invalid targets and claims beyond one slot's exact required quantity. */
export const checkRuntimeDeliveriesFn = ({
	runtime,
	itemIndex,
}: checkRuntimeDeliveriesFn.Props) => {
	const population =
		itemIndex?.runtime === runtime ? itemIndex : indexRuntimeValidationItemsFn(runtime);
	if (population.outboundDeliveries.length === 0) return [];
	const issues: DeliveryTargetIssueSchema.Type[] = [];
	const storedQuantityBySlot = new Map<string, number>();
	const claimsBySlot = new Map<string, ValidClaims>();

	for (const item of population.inputs) {
		if (item.location.scope !== LocationScopeEnumSchema.enum.Input) continue;
		const key = readInputSlotKeyFn(item.location);
		// Every stored root occupies capacity, including a separately diagnosed selector mismatch.
		storedQuantityBySlot.set(key, (storedQuantityBySlot.get(key) ?? 0) + 1);
	}

	for (const item of population.outboundDeliveries) {
		const delivery = narrowDeliveryRuntimeItemFn(item);
		if (Option.isNone(delivery)) continue;
		const current = delivery.value;
		if (current.location.phase !== "outbound") continue;
		const { target } = current.location;
		const issueFn = (
			reason: DeliveryTargetIssueReasonEnumSchema.Type,
		): DeliveryTargetIssueSchema.Type => ({
			itemIds: [
				current.id,
			],
			reason,
			target,
			type: RuntimeCheckIssueEnumSchema.enum.DeliveryTarget,
		});

		const owner = population.byId?.get(target.ownerItemId);
		if (owner === undefined) {
			issues.push(issueFn(DeliveryTargetIssueReasonEnumSchema.enum.OwnerMissing));
			continue;
		}
		if (owner.location.scope !== LocationScopeEnumSchema.enum.Board) {
			issues.push(issueFn(DeliveryTargetIssueReasonEnumSchema.enum.OwnerNotOnBoard));
			continue;
		}
		const line = readItemLineUseFn({
			item: owner.item,
			executionUid: target.executionUid,
		});
		if (line?.type !== "production") {
			issues.push(issueFn(DeliveryTargetIssueReasonEnumSchema.enum.LineMissing));
			continue;
		}

		const input = line.input[target.inputIndex];
		// biome-ignore lint/plugin/review-if-heavy-block: Owner, line, slot, selector, and closure are independent ordered admission guards; grouping follows only after all pass.
		if (input === undefined || input.type !== TypeSchema.enum.Materials) {
			issues.push(issueFn(DeliveryTargetIssueReasonEnumSchema.enum.SlotInvalid));
			continue;
		}
		if (
			!matchesItemSelectorFn({
				item: current.item,
				selector: input.query.selector,
			})
		) {
			issues.push(issueFn(DeliveryTargetIssueReasonEnumSchema.enum.SelectorMismatch));
			continue;
		}
		if (
			isLineInputClosedFn({
				ownerItemId: owner.id,
				executionUid: line.uid,
				runtime,
			})
		) {
			issues.push(issueFn(DeliveryTargetIssueReasonEnumSchema.enum.SlotClosed));
			continue;
		}
		const key = readInputSlotKeyFn(target);
		const claims = claimsBySlot.get(key);
		if (claims === undefined)
			claimsBySlot.set(key, {
				target,
				input,
				itemIds: [
					current.id,
				],
			});
		else claims.itemIds.push(current.id);
	}

	// Map insertion order retains the first valid claim's target and diagnostic position.
	for (const [key, claims] of claimsBySlot) {
		const storedQuantity = storedQuantityBySlot.get(key) ?? 0;
		const claimedQuantity = claims.itemIds.length;
		const remainingTargetQuantity = Math.max(0, claims.input.quantity - storedQuantity);
		if (claimedQuantity > remainingTargetQuantity) {
			issues.push({
				itemIds: claims.itemIds,
				reason: DeliveryTargetIssueReasonEnumSchema.enum.ClaimsExceedTarget,
				target: claims.target,
				type: RuntimeCheckIssueEnumSchema.enum.DeliveryTarget,
			});
		}
	}

	return issues;
};
