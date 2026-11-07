import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { readGraphOperationSummaryFn } from "~/graph/fn/readGraphOperationSummaryFn";
import { readGraphFlowEvidenceFn } from "~/graph/fn/readGraphFlowEvidenceFn";
import { spaceConfigFn } from "./compileGraphFactsFn.test/spaceConfigFn";

it("keeps Space direct plans and their Condition references separate from matching Item identities", () => {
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
	const operations = facts.operations.filter((operation) => operation.owner === "space:T");
	expect(operations.map((operation) => operation.kind)).toEqual([
		"interval",
		"interval",
		"reaction",
	]);
	const nodes = new Map(
		facts.nodes.map((node) => [
			node.id,
			node,
		]),
	);
	for (const operation of operations) {
		expect(operation.kind).not.toBe("line");
		const summary = readGraphOperationSummaryFn(operation, "Behavior room");
		expect(summary.availableConditionUid).toBe("gate");
		const output = facts.edges.find(
			(edge) => edge.operationId === operation.id && edge.to === "item:B",
		);
		if (output === undefined) throw Error("Missing direct plan output");
		expect(output.kind).toBe(
			operation.kind === "reaction" ? "reaction-item-outcome" : "interval-item-outcome",
		);
		expect(output.source.slice(0, 4)).toEqual(operation.source);
		const text = readGraphFlowEvidenceFn(
			operation,
			output,
			"owner",
			[
				"space:T",
			],
			nodes,
		).facts.join("\n");
		expect(text).toContain(`Space gate [${JSON.stringify(spaceGate)}]`);
		expect(
			facts.edges.filter(
				(edge) =>
					edge.operationId === operation.id &&
					[
						"line-material",
						"counter-input",
					].includes(edge.kind),
			),
		).toHaveLength(0);
	}
});
