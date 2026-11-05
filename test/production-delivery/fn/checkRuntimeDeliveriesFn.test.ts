import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { describe, expect, it } from "vitest";

import { inputRuntimeTestConfig } from "~test/production-input/support/inputRuntimeTestConfig";
import { checkRuntimeDeliveriesFn } from "~/production-delivery/fn/checkRuntimeDeliveriesFn";
import type { DeliveryTargetIssueSchema } from "~/production-delivery/schema/DeliveryTargetIssueSchema";
import {
	deliveryFn,
	ownerFn,
	runtimeFn,
	storedFn,
	targetFn,
	validRuntimeFn,
} from "./checkRuntimeDeliveriesFn.test/fixtures";

describe("delivery invariant snapshot indexes", () => {
	it("preserves admission precedence and places aggregate overflow after individual diagnostics", () => {
		const owner = ownerFn();
		owner.item = {
			...owner.item,
			reactions: [
				{
					uid: "reaction:line",
					title: "React",
					conditionUid: "condition:daytime",
					lines: [
						{
							lineUid: "line",
							weight: 1,
						},
					],
				},
			],
		};
		const closed = ownerFn("closed");
		const nonBoard = storedFn("non-board");
		const first = deliveryFn("first");
		const missing = deliveryFn("missing", targetFn("absent", "absent", 9));
		const offBoard = deliveryFn("off-board", targetFn(nonBoard.id, "absent", 9));
		const line = deliveryFn("line-missing", targetFn(owner.id, "absent", 9));
		const reaction = deliveryFn("reaction-target", {
			...targetFn(owner.id),
			executionUid: readItemLineUseUidFn({
				type: "reaction",
				uid: "reaction:line",
				lineUid: "line",
			}),
		});
		const slot = deliveryFn("slot-invalid", targetFn(owner.id, "line", 9));
		const mismatch = {
			...deliveryFn("selector-mismatch", targetFn(closed.id)),
			item: inputRuntimeTestConfig.items.stone!,
		};
		const closedClaim = deliveryFn("closed-claim", targetFn(closed.id));
		const returning = {
			...deliveryFn("returning"),
			location: {
				scope: "delivery" as const,
				phase: "returning" as const,
				generation: 1,
				remainingDurationMs: 100,
				origin: first.location.origin,
				returnFrom: first.location.origin,
			},
		};
		const runtime = runtimeFn([
			owner,
			closed,
			nonBoard,
			first,
			missing,
			offBoard,
			line,
			reaction,
			slot,
			mismatch,
			closedClaim,
			returning,
			storedFn("stored"),
			deliveryFn("second"),
		]);
		runtime.jobs = [
			{
				id: "job",
				ownerItemId: closed.id,
				lineUid: "line",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line",
				}),
				durationMs: 1000,
				remainingMs: 500,
			},
		];
		const rejected = [
			[
				missing,
				"owner-missing",
			],
			[
				offBoard,
				"owner-not-on-board",
			],
			[
				line,
				"line-missing",
			],
			[
				reaction,
				"line-missing",
			],
			[
				slot,
				"slot-invalid",
			],
			[
				mismatch,
				"selector-mismatch",
			],
			[
				closedClaim,
				"slot-closed",
			],
		] as const;
		const issues: DeliveryTargetIssueSchema.Type[] = rejected.map(([delivery, reason]) => ({
			itemIds: [
				delivery.id,
			],
			reason,
			target: delivery.location.target,
			type: "delivery:target",
		}));
		issues.push({
			itemIds: [
				"first",
				"second",
			],
			reason: "claims-exceed-target",
			target: targetFn(),
			type: "delivery:target",
		});
		expect(
			checkRuntimeDeliveriesFn({
				runtime,
			}),
		).toEqual(issues);
		expect(
			checkRuntimeDeliveriesFn({
				runtime: {
					...runtime,
					jobs: [],
				},
			}),
		).toEqual(issues.filter((issue) => issue.reason !== "slot-closed"));
	});

	it("keeps exact target groups, first duplicate owners, and snapshot-local stored capacity", () => {
		const a = targetFn("a|b", "c");
		const b = targetFn("a", "b|c");
		const slot = targetFn("a|b", "c", 1);
		const other = targetFn("a|b", "other");
		const owner = ownerFn(a.ownerItemId, "c");
		owner.item = {
			...owner.item,
			lines: [
				...owner.item.lines,
				{
					...owner.item.lines[0]!,
					uid: "other",
				},
			],
		};
		owner.item.production!.lines.push({
			...owner.item.production!.lines[0]!,
			uid: "other",
			lineUid: "other",
		});
		const storedStone = {
			...storedFn("stored:a", a),
			item: inputRuntimeTestConfig.items.stone!,
		};
		const runtime = runtimeFn([
			owner,
			ownerFn(b.ownerItemId, "b|c"),
			{
				...owner,
				item: {
					...owner.item,
					lines: [],
				},
			},
			deliveryFn("a:first", a),
			deliveryFn("b:first", b),
			deliveryFn("slot:first", slot),
			deliveryFn("other", other),
			storedStone,
			storedFn("stored:b", b),
			storedFn("stored:slot", slot),
			deliveryFn("a:second", a),
			deliveryFn("b:second", b),
			deliveryFn("slot:second", slot),
		]);
		for (const item of runtime.items) {
			if (item.location.scope === "delivery" && item.location.phase === "outbound")
				Object.freeze(item.location.target);
			Object.freeze(item.location);
			Object.freeze(item);
		}
		Object.freeze(runtime.items);
		Object.freeze(runtime);
		const groups = [
			[
				a,
				"a",
			],
			[
				b,
				"b",
			],
			[
				slot,
				"slot",
			],
		] as const;
		const issues: DeliveryTargetIssueSchema.Type[] = groups.map(([target, prefix]) => ({
			itemIds: [
				`${prefix}:first`,
				`${prefix}:second`,
			],
			reason: "claims-exceed-target",
			target,
			type: "delivery:target",
		}));
		expect(
			checkRuntimeDeliveriesFn({
				runtime,
			}),
		).toEqual(issues);
		expect(
			checkRuntimeDeliveriesFn({
				runtime: {
					...runtime,
					items: runtime.items.filter((item) => item.location.scope !== "input"),
				},
			}),
		).toEqual([]);
		// Only admitted claims count; a selector mismatch cannot overflow an otherwise full target.
		expect(
			checkRuntimeDeliveriesFn({
				runtime: runtimeFn([
					ownerFn(),
					deliveryFn("valid"),
					{
						...deliveryFn("invalid"),
						item: inputRuntimeTestConfig.items.stone!,
					},
					storedFn("stored"),
				]),
			}),
		).toEqual([
			{
				itemIds: [
					"invalid",
				],
				reason: "selector-mismatch",
				target: targetFn(),
				type: "delivery:target",
			},
		]);
	});

	it("bounds population scans and claim grouping for many distinct slots with stored material", () => {
		let targetReads = 0;
		let itemReads = 0;
		const count = 150;
		const runtime = validRuntimeFn(count, true);
		for (const item of runtime.items) {
			if (item.location.scope !== "delivery" || item.location.phase !== "outbound") continue;
			item.location.target = new Proxy(item.location.target, {
				get(target, key, receiver) {
					if (key === "ownerItemId" || key === "executionUid" || key === "inputIndex")
						targetReads++;
					return Reflect.get(target, key, receiver);
				},
			});
		}
		runtime.items = new Proxy(runtime.items, {
			get(target, key, receiver) {
				if (typeof key === "string" && /^\d+$/.test(key)) itemReads++;
				return Reflect.get(target, key, receiver);
			},
		});
		expect(
			checkRuntimeDeliveriesFn({
				runtime,
			}),
		).toEqual([]);
		expect(itemReads).toBeLessThanOrEqual(4 * count * 3);
		expect(targetReads).toBeLessThanOrEqual(12 * count);
	});
});
