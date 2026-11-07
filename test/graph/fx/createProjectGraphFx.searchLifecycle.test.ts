import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import { searchProjectFn } from "./graphOperationIndex.test/fixtures";

it("builds a captured reader's first search from detached terms after caller mutation and replacement", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = searchProjectFn();
	const owner = requireConfigItem(project.config, "A");
	const participant = requireConfigItem(project.config, "B");
	const line = owner.production?.lines.find((candidate) => candidate.uid === "production:c");
	if (line === undefined) throw new Error("Missing fixture line.");
	owner.keywords = "tangerine";
	const original = await Effect.runPromise(graph.publishFx(project));
	owner.title = "Zinc Observatory";
	owner.keywords = "obsidian";
	participant.title = "Jade Monolith";
	line.title = "Quartz Ledger";
	const replacement = await Effect.runPromise(graph.publishFx(project));
	expect(replacement.revision).toBe(original.revision);
	expect(replacement.snapshotId).not.toBe(original.snapshotId);
	owner.title = "Orchid Basin";
	owner.keywords = "saffron";
	participant.title = "Solar Meridian";
	line.title = "Neon Orbital";

	for (const terms of [
		{
			reader: original,
			node: "tangerine",
			owner: "Beagle Puppy",
			participant: "Bio-Waste",
			title: "Plague Exposure",
		},
		{
			reader: replacement,
			node: "obsidian",
			owner: "Zinc Observatory",
			participant: "Jade Monolith",
			title: "Quartz Ledger",
		},
	]) {
		const nodes = await Effect.runPromise(
			terms.reader.discoveryFx({
				kind: "search",
				query: terms.node,
			}),
		);
		expect(
			nodes.nodes.map((node) => [
				node.id,
				node.title,
			]),
		).toEqual([
			[
				"item:A",
				terms.owner,
			],
		]);
		for (const [scope, text] of [
			[
				"title",
				terms.title,
			],
			[
				"owner",
				terms.owner,
			],
			[
				"participant",
				terms.participant,
			],
		]) {
			const result = await Effect.runPromise(
				terms.reader.discoveryFx({
					kind: "operations",
					operationKinds: [
						"line",
					],
					search: {
						text,
						scope,
					},
				}),
			);
			expect(result.operations.some((operation) => operation.title === terms.title)).toBe(
				true,
			);
		}
	}
});
