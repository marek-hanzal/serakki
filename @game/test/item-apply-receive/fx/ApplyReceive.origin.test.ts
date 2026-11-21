import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
	itemOutputFn,
	sequenceFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { exactDropCommandFn } from "~test/item-apply-receive/support/attemptInteractionFx";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";

const L = {
	removeTarget: 601,
	replaceTarget: 602,
	originCondition: 701,
	originGroup: 702,
} as const;
/** The Source at (0,0) applies to the Target at (7,1) on a 9x3 Board. */
const interactFx = (rule: createInteractionTestConfig.Interaction) =>
	Effect.gen(function* () {
		const config = createInteractionTestConfig({
			board: {
				width: 9,
				height: 3,
			},
			rule,
		});
		config.items[U.source].conditions.push({
			uid: L.originCondition,
			title: "Source at the captured origin",
			root: {
				type: "group",
				operator: "and",
				uid: L.originGroup,
				title: "Source at the captured origin",
				children: [
					{
						type: "range",
						min: 1,
						query: {
							distance: "self",
							selector: {
								type: "item",
								itemUid: U.source,
							},
						},
						not: false,
					},
				],
				not: false,
			},
		});
		const fixture = yield* createDropFixtureFx(config),
			source = fixture.spawnFn(U.source, 0, 0),
			target = fixture.spawnFn(U.target, 7, 1);
		expect(fixture.dropFn(exactDropCommandFn(source, target)).result.kind).toBe("interaction");
		return {
			runtime: fixture.readCheckpointFn().state,
			source,
			target,
		};
	});
const distanceFn = ({
	location,
}: {
	location: {
		position: {
			x: number;
			y: number;
		};
	};
}) => Math.abs(location.position.x - 7) + Math.abs(location.position.y - 1);

describe("Apply/Receive origins", () => {
	it.effect(
		"emits gated output around the removed receiver from its own pinned origin and returns the tool beside the captured cell",
		() =>
			Effect.gen(function* () {
				const { runtime, source, target } = yield* interactFx({
					uid: L.removeTarget,
					on: "apply",
					selector: {
						type: "item",
						itemUid: U.target,
					},
					dragged: {
						...sequenceFn(
							{
								...itemOutputFn({
									quantity: 3,
								}),
								available: L.originCondition,
							},
							{
								type: "item",
								subject: "self",
								placement: "drop",
							},
						),
						available: L.originCondition,
					},
					receiver: sequenceFn({
						type: "remove",
					}),
				});
				const output = runtime.items.filter((item) => item.itemUid === U.output);
				expect(output).toHaveLength(3);
				for (const item of output) {
					expect(distanceFn(item)).toBe(1);
				}
				expect(runtime.items.find((item) => item.id === target.id)).toBeUndefined();
				const tool = runtime.items.find((item) => item.id === source.id);
				if (tool === undefined) throw new Error("Expected the surviving tool.");
				expect(distanceFn(tool)).toBe(1);
			}),
	);

	it.effect("emits beside a replaced receiver even after the dragged source is consumed", () =>
		Effect.gen(function* () {
			const { runtime, source, target } = yield* interactFx({
				uid: L.replaceTarget,
				on: "apply",
				selector: {
					type: "item",
					itemUid: U.target,
				},
				dragged: sequenceFn({
					type: "remove",
				}),
				receiver: sequenceFn(
					{
						type: "replace",
						itemUid: U.result,
					},
					itemOutputFn(),
				),
			});
			expect(runtime.items.find((item) => item.id === source.id)).toBeUndefined();
			expect(runtime.items.find((item) => item.itemUid === U.result)?.location).toEqual(
				target.location,
			);
			const output = runtime.items.find((item) => item.itemUid === U.output);
			if (output === undefined) throw new Error("Expected Board output.");
			expect(distanceFn(output)).toBe(1);
		}),
	);
});
