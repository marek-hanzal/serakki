import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import {
	createMergeTestConfig,
	guaranteedMergeOutput,
} from "~test/item-merge/support/createMergeTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { mergeItemsFx } from "~/item-merge/fx/mergeItemsFx";
import type { MergeSchema } from "~/item-merge/schema/MergeSchema";
import type { OutcomeRuleSchema } from "~/outcome/schema/OutcomeRuleSchema";

const targetLocation = {
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x: 7,
		y: 1,
	},
};
const runMergeFx = (rule: MergeSchema.Type) =>
	Effect.gen(function* () {
		const source = yield* spawnItemFx({
			id: "tool",
			itemUid: "source",
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
		});
		const target = yield* spawnItemFx({
			id: "receiver",
			itemUid: "target",
			location: targetLocation,
		});
		yield* mergeItemsFx({
			sourceItemId: source.id,
			sourceRevision: source.revision,
			targetItemId: target.id,
			targetRevision: target.revision,
		});
		return yield* readRuntimeFx();
	}).pipe(
		useGameFx({
			config: createMergeTestConfig({
				board: {
					width: 9,
					height: 3,
				},
				rule,
			}),
		}),
	);

describe("merge interaction origin", () => {
	it("emits a removed receiver's burst at its captured cell and returns the same tool beside it", () => {
		const runtime = Effect.runSync(
			runMergeFx({
				target: {
					type: "item",
					itemUid: "target",
				},
				action: "use",
				effect: "remove",
				outcome: guaranteedMergeOutput({
					quantity: 3,
				}),
			}),
		);
		const output = runtime.items.filter((item) => item.item.uid === "output");
		expect(output).toHaveLength(3);
		expect(
			output.some(
				(item) =>
					item.location.scope === "board" &&
					item.location.position.x === 7 &&
					item.location.position.y === 1,
			),
		).toBe(true);
		for (const item of output) {
			expect(item.location.scope).toBe("board");
			if (item.location.scope !== "board") throw new Error("Expected Board output.");
			expect(
				Math.abs(item.location.position.x - 7) + Math.abs(item.location.position.y - 1),
			).toBeLessThanOrEqual(1);
		}
		expect(runtime.items.find((item) => item.id === "receiver")).toBeUndefined();
		const tool = runtime.items.find((item) => item.id === "tool");
		expect(tool?.item.uid).toBe("source");
		if (tool?.location.scope !== "board") throw new Error("Expected the surviving tool.");
		expect(
			Math.abs(tool.location.position.x - 7) + Math.abs(tool.location.position.y - 1),
		).toBe(1);
	});

	it("emits beside a replaced receiver even after the dragged source is consumed", () => {
		const runtime = Effect.runSync(
			runMergeFx({
				target: {
					type: "item",
					itemUid: "target",
				},
				action: "consume",
				effect: "replace",
				result: "result",
				outcome: guaranteedMergeOutput(),
			}),
		);
		expect(runtime.items.find((item) => item.id === "tool")).toBeUndefined();
		expect(runtime.items.find((item) => item.id === "receiver")).toMatchObject({
			item: {
				uid: "result",
			},
			location: targetLocation,
		});
		const output = runtime.items.find((item) => item.item.uid === "output");
		if (output?.location.scope !== "board") throw new Error("Expected Board output.");
		expect(
			Math.abs(output.location.position.x - 7) + Math.abs(output.location.position.y - 1),
		).toBe(1);
	});

	it("evaluates set and result gates at the receiver in the pinned snapshot before removal", () => {
		const gate = {
			type: "enable",
			when: [
				{
					type: "exists",
					query: {
						distance: "self",
						selector: {
							type: "item",
							itemUid: "target",
						},
					},
				},
			],
		} satisfies OutcomeRuleSchema.Type;
		const outcome = guaranteedMergeOutput();
		outcome[0].rules = [
			gate,
		];
		outcome[0].roll[0].outcome[0].rules = [
			gate,
		];
		const runtime = Effect.runSync(
			runMergeFx({
				target: {
					type: "item",
					itemUid: "target",
				},
				action: "use",
				effect: "remove",
				outcome,
			}),
		);
		expect(runtime.items.find((item) => item.id === "receiver")).toBeUndefined();
		expect(runtime.items.filter((item) => item.item.uid === "output")).toHaveLength(1);
	});
});
