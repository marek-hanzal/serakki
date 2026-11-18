import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	CraftTestUids as U,
	craftCompletionConfig,
} from "./completeJobTransitionFx.craft.test/config";

it.each([
	{
		title: "preserves the Board tool while later authored output uses the removed owner's cell",
		itemUid: U.toolCraft,
		line: U.toolLine,
		tool: true,
	},
	{
		title: "places ordered craft output from the departed owner's origin",
		itemUid: U.ordered,
		line: U.orderedLine,
		tool: false,
	},
])("$title", async ({ itemUid, line, tool }) => {
	const authored = structuredClone(craftCompletionConfig);
	const home = authored.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Craft fixture lost its home.");
	home.board = [
		{
			itemUid,
			x: 0,
			y: 0,
		},
		...(tool
			? [
					{
						itemUid: U.tool,
						x: 1,
						y: 0,
					},
				]
			: []),
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(authored),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const initial = engine.readCheckpointFn();
				const owner = initial.state.items.find((item) => item.itemUid === itemUid);
				if (owner === undefined) throw new Error("Craft fixture lost its owner.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: line,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 2,
						},
					}).outcome.kind,
				).toBe("ok");
				const completed = engine.readCheckpointFn();
				expect(completed.state.jobs).toEqual([]);
				expect(completed.state.items.some(({ id }) => id === owner.id)).toBe(false);
				if (tool) {
					expect(
						completed.state.items.find(({ itemUid }) => itemUid === U.product)
							?.location,
					).toEqual(owner.location);
					expect(completed.state.items.find(({ itemUid }) => itemUid === U.tool)).toEqual(
						initial.state.items.find(({ itemUid }) => itemUid === U.tool),
					);
				} else {
					expect(
						completed.state.items.find(({ itemUid }) => itemUid === U.bonus)?.location,
					).toEqual(owner.location);
					expect(completed.state.items.some(({ itemUid }) => itemUid === U.result)).toBe(
						true,
					);
				}
			}),
		),
	);
});
