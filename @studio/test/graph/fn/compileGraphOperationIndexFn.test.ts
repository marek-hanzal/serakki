import { readGraphLogicIdFn } from "~studio/graph/fn/readGraphLogicIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { expect, it } from "vitest";
import { compileGraphFactsFn } from "~studio/graph/fn/compileGraphFactsFn";
import { compileGraphOperationIndexFn } from "~studio/graph/fn/compileGraphOperationIndexFn";
import { configFn, itemFn, lineFn, outputFn, queryFn } from "./compileGraphFactsFn.test/fixtures";

it("indexes owner-only operations, exact targets, real outputs and guard references as separate roles", () => {
	const facts = compileGraphFactsFn(
		prepareGameConfigFn(
			configFn({
				101: itemFn(101, {
					title: "A",
					interval: [
						{
							uid: 802,
							intervalMs: 1000,
							type: "sequence",
							outcome: [],
						},
					],
					production: {
						lines: [
							lineFn(518, {
								title: "line",
								description: "line",
								input: [
									{
										type: "materials",
										query: queryFn(120),
										quantity: 1,
									},
								],
								outcome: {
									type: "roll-set",
									sets: [
										{
											...outputFn(119).sets[0],
											available: 2010,
										},
									],
								},
							}),
						].map((line) => ({
							...line,
							uid: line.uid,
							runtimeMs: 0,
							ui: "default",
						})),
					},
					interactions: [
						{
							uid: 4012,
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: 125,
							},
							dragged: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										weight: 1,
										roll: [
											{
												chance: 1,
												outcome: [
													{
														type: "remove",
													},
												],
											},
										],
									},
								],
							},
							receiver: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										weight: 1,
										roll: [
											{
												chance: 1,
												outcome: [
													{
														type: "replace",
														itemUid: 122,
													},
												],
											},
										],
									},
								],
							},
						},
						{
							uid: 4013,
							on: "receive" as const,
							selector: {
								type: "any",
							},
							dragged: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										weight: 1,
										roll: [
											{
												chance: 1,
												outcome: [
													{
														type: "item",
														subject: "self",
														placement: "drop",
														destination: {
															type: "space",
															spaceUid: 211,
														},
													},
												],
											},
										],
									},
								],
							},
						},
					],
				}),
			}),
		),
	);
	const participants = compileGraphOperationIndexFn(facts).participants;
	const rolesFn = (operationId: string) =>
		participants
			.filter((entry) => entry.operationId === operationId)
			.map(({ nodeId, role }) => `${role}:${nodeId}`)
			.sort();
	expect(
		rolesFn(
			JSON.stringify([
				"item:101",
				"interval",
				802,
			]),
		),
	).toEqual([
		"owner:item:101",
	]);
	expect(
		rolesFn(
			JSON.stringify([
				"production",
				518,
			]),
		),
	).toEqual([
		"input:item:120",
		"output:item:119",
		"owner:item:101",
		"reference:" +
			readGraphLogicIdFn({
				kind: "condition",
				ownerItemUid: 101,
				uid: 2010,
			}),
	]);
	expect(
		rolesFn(
			JSON.stringify([
				"item:101",
				"interaction",
				4012,
			]),
		),
	).toEqual([
		"owner:item:101",
		"source:item:101",
		"target:item:125",
	]);
	expect(
		rolesFn(
			JSON.stringify([
				"item:101",
				"interaction",
				4013,
			]),
		),
	).toEqual([
		"owner:item:101",
		"source:item:101",
		"target:item:101",
	]);
});

it("keeps parallel authored roles while sharing one whole operation and each authored output occurrence", () => {
	const input = {
		type: "materials",
		query: queryFn(120),
		quantity: 1,
	};
	const index = compileGraphOperationIndexFn(
		compileGraphFactsFn(
			prepareGameConfigFn(
				configFn({
					116: itemFn(116, {
						title: "owner",
						production: {
							lines: [
								{
									...lineFn(531, {
										title: "use:disabled",
										description: "use:disabled",
										outcome: outputFn(119),
									}),
									runtimeMs: 0,
									runWhile: 100466,
								},
								{
									...lineFn(512, {
										title: "active",
										description: "active",
										input: [
											input,
											input,
										],
										outcome: outputFn(119),
									}),
									runtimeMs: 0,
								},
								{
									...lineFn(521, {
										title: "outputless",
										description: "outputless",
									}),
									runtimeMs: 0,
								},
							],
						},
					}),
					120: itemFn(120, {
						title: "provider",
					}),
					119: itemFn(119, {
						title: "product",
					}),
				}),
			),
		),
	);
	const active = index.operations.find(
		({ operation }) => operation.kind === "line" && operation.data.uid === 512,
	)!;
	const disabled = index.operations.find(
		({ operation }) => operation.kind === "line" && operation.data.uid === 531,
	)!;
	const outputless = index.operations.find(
		({ operation }) => operation.kind === "line" && operation.data.uid === 521,
	)!;
	const inputs = index.participants.filter(
		(entry) => entry.operationId === active.operation.id && entry.role === "input",
	);
	expect(inputs).toHaveLength(2);
	expect(new Set(inputs.map((entry) => entry.edgeId)).size).toBe(2);
	expect(active.sources).toEqual([
		{
			node: "item:116",
			role: "owner",
		},
		{
			node: "item:120",
			role: "input",
		},
	]);
	expect(active.outputs).toHaveLength(1);
	expect(index.outgoing.get("item:116")).toEqual([
		active,
		disabled,
	]);
	expect(index.outgoing.get("item:120")?.[0]).toBe(active);
	expect(disabled.outputs).toHaveLength(1);
	expect(outputless.outputs).toEqual([]);
	expect(
		index.participants
			.filter((entry) => entry.operationId === disabled.operation.id)
			.map((entry) => entry.role)
			.sort(),
	).toEqual([
		"output",
		"owner",
		"reference",
	]);
	expect(
		index.participants
			.filter((entry) => entry.operationId === outputless.operation.id)
			.map((entry) => entry.role)
			.sort(),
	).toEqual([
		"owner",
	]);
});
