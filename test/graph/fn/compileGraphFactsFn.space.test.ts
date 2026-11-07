import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { spaceConfigFn } from "./compileGraphFactsFn.test/spaceConfigFn";

it("keeps Space Conditions separate from matching Item identities without executable Space operations", () => {
	const facts = compileGraphFactsFn(prepareGameConfigFn(spaceConfigFn()));
	const itemGate = readGraphLogicIdFn({
		kind: "condition",
		ownerItemUid: "T",
		uid: "gate",
	});
	const spaceGate = readGraphLogicIdFn({
		kind: "condition",
		ownerSpaceUid: "T",
		uid: "gate",
	});
	expect(itemGate).not.toBe(spaceGate);
	expect(facts.nodes.find(({ id }) => id === itemGate)).toMatchObject({
		ownerItemUid: "T",
		title: "Item gate",
	});
	expect(facts.nodes.find(({ id }) => id === spaceGate)).toMatchObject({
		ownerSpaceUid: "T",
		title: "Space gate",
	});
	expect(facts.operations.filter(({ owner }) => owner === "space:T")).toEqual([]);
});
