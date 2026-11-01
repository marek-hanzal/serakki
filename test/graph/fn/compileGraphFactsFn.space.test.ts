import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGraphFactsFn } from "~/graph/fn/compileGraphFactsFn";
import { readGraphLogicIdFn } from "~/graph/fn/readGraphLogicIdFn";
import { readGraphOperationSummaryFn } from "~/graph/fn/readGraphOperationSummaryFn";
import { readGraphDiscoveryNodeFn } from "~/graph/fn/readGraphDiscoveryNodeFn";
import { readGraphFlowEvidenceFn } from "~/graph/fn/readGraphFlowEvidenceFn";
import { spaceConfigFn } from "./compileGraphFactsFn.test/spaceConfigFn";

it("keeps Space behavior owner-qualified and preserves every consumer and authored input/output occurrence", () => {
	const source = spaceConfigFn();
	const facts = compileGraphFactsFn(prepareGameConfigFn(source));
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
	expect(spaceGate).not.toBe(itemGate);
	const node = facts.nodes.find(({ id }) => id === spaceGate);
	expect(node).toMatchObject({
		ownerSpaceUid: "T",
		title: "Space gate",
		source: [
			"spaces",
			0,
			"conditions",
			2,
		],
	});
	if (node === undefined) throw new Error("Missing Space Condition node.");
	expect(readGraphDiscoveryNodeFn(node)).toMatchObject({
		ownerSpaceUid: "T",
		localUid: "gate",
	});
	const lines = facts.operations.filter(
		(operation) => operation.owner === "space:T" && operation.kind === "line",
	);
	expect(lines).toHaveLength(3);
	const summaries = lines.map((operation) =>
		readGraphOperationSummaryFn(operation, "Behavior room"),
	);
	expect(summaries).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				consumer: "reaction",
				weight: 3,
				reactionConditionUid: "gate",
			}),
			expect.objectContaining({
				consumer: "interval",
				weight: 5,
				trigger: "clock-interval",
			}),
			expect.objectContaining({
				consumer: "lifetime",
				weight: 7,
				trigger: "space-lifetime",
			}),
		]),
	);
	for (const operation of lines) {
		expect(operation.kind === "line" ? operation.selfItemUids : undefined).toEqual([]);
		const summary = readGraphOperationSummaryFn(operation, "Behavior room");
		expect(summary).not.toHaveProperty("terminationCause");
		expect(summary).toMatchObject({
			runtimeSeconds: undefined,
			default: undefined,
		});
		expect(
			facts.edges.filter(
				({ operationId, kind }) => operationId === operation.id && kind === "line-material",
			),
		).toHaveLength(1);
		expect(
			facts.edges.filter(
				({ operationId, kind }) => operationId === operation.id && kind === "counter-input",
			),
		).toHaveLength(1);
		expect(
			facts.edges.filter(
				({ operationId, kind }) =>
					operationId === operation.id && kind === "line-item-outcome",
			),
		).toHaveLength(1);
		expect(
			facts.edges.find(
				({ operationId, kind, annotations }) =>
					operationId === operation.id &&
					kind === "line-condition" &&
					annotations.conditionField === "enable",
			)?.to,
		).toBe(spaceGate);
	}
	const reaction = lines.find(
		(operation) => operation.kind === "line" && operation.execution?.type === "reaction",
	);
	expect(reaction).toMatchObject({
		source: [
			"spaces",
			0,
			"lines",
			0,
		],
		executionSource: [
			"spaces",
			0,
			"reactions",
			0,
			"lines",
			0,
		],
	});
	expect(
		facts.edges.find(
			({ operationId, kind }) =>
				operationId === reaction?.id && kind === "reaction-condition",
		),
	).toMatchObject({
		to: spaceGate,
		source: [
			"spaces",
			0,
			"reactions",
			0,
			"conditionUid",
		],
	});
	if (reaction === undefined) throw new Error("Missing Space Reaction operation.");
	const output = facts.edges.find(
		(edge) => edge.operationId === reaction.id && edge.kind === "line-item-outcome",
	);
	if (output === undefined) throw new Error("Missing Space Reaction output.");
	const nodes = new Map(
		facts.nodes.map((node) => [
			node.id,
			node,
		]),
	);
	const evidence = readGraphFlowEvidenceFn(
		reaction,
		output,
		"owner",
		[
			"space:T",
		],
		nodes,
	);
	const text = evidence.facts.join("\n");
	const gateLabel = `Space gate [${JSON.stringify(spaceGate)}]`;
	const alwaysLabel = `Always [${JSON.stringify(
		readGraphLogicIdFn({
			kind: "condition",
			ownerSpaceUid: "T",
			uid: "condition:always",
		}),
	)}]`;
	expect(text).toContain(`Trigger Condition: ${gateLabel}`);
	expect(text).toContain(`enable Condition: ${gateLabel}`);
	expect(text).toContain(`Output set 1 enable Condition: ${alwaysLabel}`);
	expect(text).toContain(`Selected outcome enable Condition: ${alwaysLabel}`);
	expect(text).toContain(
		`Input 2: Counter Energy [${JSON.stringify(
			readGraphLogicIdFn({
				kind: "counter",
				ownerItemUid: "B",
				uid: "energy",
			}),
		)}]; cost=2`,
	);
	const interval = lines.find(
		(operation) => operation.kind === "line" && operation.execution?.type === "interval",
	);
	if (interval?.kind !== "line" || interval.execution?.type !== "interval")
		throw new Error("Missing Space Interval operation.");
	const intervalOutput = facts.edges.find(
		(edge) => edge.operationId === interval.id && edge.kind === "line-item-outcome",
	);
	if (intervalOutput === undefined) throw new Error("Missing Space Interval output.");
	const intervalText = readGraphFlowEvidenceFn(
		interval,
		intervalOutput,
		"owner",
		[
			"space:T",
		],
		nodes,
	).facts.join("\n");
	expect(intervalText).toContain(
		`Consumer=interval; trigger=clock-interval; executionUid=${interval.execution.uid}`,
	);
	expect(intervalText).not.toContain("runtimeSeconds=");
	expect(intervalText).not.toContain("default=");
	const ids = lines.map(({ id }) => id);
	source.spaces[0]!.title = "Renamed";
	expect(
		compileGraphFactsFn(prepareGameConfigFn(source))
			.operations.filter(
				(operation) => operation.owner === "space:T" && operation.kind === "line",
			)
			.map(({ id }) => id),
	).toEqual(ids);
});
