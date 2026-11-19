import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~studio/graph/fx/createProjectGraphFx";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { adversarialConfigFn, lineFn } from "../fn/compileGraphFactsFn.test/fixtures";
import { projectFn } from "./createProjectGraphFx.test/fixtures";

it("filters authored Outcome objects across alternatives without treating Apply/Receive headers as Item outcomes", async () => {
	const graph = await Effect.runPromise(createProjectGraphFx());
	const project = {
		...projectFn([]),
		config: prepareGameConfigFn(adversarialConfigFn()),
	};
	project.config.music = {
		playlists: {
			6501: {
				title: "Quiet playlist",
				tracks: [],
			},
			6502: {
				title: "Forest",
				tracks: [],
			},
		},
	};
	const initialOwner = project.config.itemById.get(101)!;
	initialOwner.production!.lines.push({
		...ProductionLineSchema.parse(
			lineFn(661, {
				title: "A-move",
				description: "A-move",
				outcome: {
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
											type: "move",
										},
										{
											type: "playlist",
											playlistUid: 6502,
										},
										{
											type: "playlist",
											playlistUid: 6501,
										},
									],
								},
							],
						},
					],
				},
			}),
		),
		uid: 661,
	});
	const listFn = async (outcomeType: "item" | "move" | "space" | "space-reset" | "playlist") =>
		Effect.runPromise(
			graph.publishFx(project).pipe(
				Effect.flatMap((publishedGraph) =>
					publishedGraph.discoveryFx({
						kind: "operations",
						filter: {
							outcomeType,
						},
					}),
				),
			),
		);
	const item = await listFn("item");
	expect(item.operations.map((operation) => operation.title)).toContain("A-L");
	expect(item.operations.map((operation) => operation.title)).toContain("A-expiry");
	expect(item.operations).not.toContainEqual(
		expect.objectContaining({
			kind: "interaction",
		}),
	);
	expect((await listFn("move")).operations.map((operation) => operation.title)).toEqual([
		"A-move",
	]);
	expect((await listFn("playlist")).operations.map((operation) => operation.title)).toEqual([
		"A-move",
	]);
	const snapshot = await Effect.runPromise(graph.publishFx(project));
	const unfiltered = await Effect.runPromise(
		snapshot.discoveryFx({
			kind: "operations",
		}),
	);
	expect(unfiltered.operations).toContainEqual(
		expect.objectContaining({
			kind: "interaction",
		}),
	);
	const playlistNodes = await Effect.runPromise(
		snapshot.discoveryFx({
			kind: "search",
			query: "playlist",
			nodeKinds: [
				"playlist",
			],
		}),
	);
	expect(playlistNodes.nodes.some(({ id }) => id === "playlist:6501")).toBe(true);
	const named = await Effect.runPromise(
		snapshot.discoveryFx({
			kind: "connections",
			from: "playlist:6502",
			direction: "in",
		}),
	);
	expect(named.nodes.find(({ id }) => id === "playlist:6502")?.title).toBe("Forest");
	expect(named.edges).toHaveLength(1);
	expect(named.edges[0]?.kind).toBe("playlist-outcome");
	const flow = await Effect.runPromise(
		snapshot.discoveryFx({
			kind: "flow",
			from: "item:101",
			to: "playlist:6502",
		}),
	);
	expect(flow.status).toBe("no");
	expect((await listFn("space")).operations.map((operation) => operation.title)).toEqual([
		"A-L",
	]);
	expect((await listFn("space-reset")).operations.map((operation) => operation.title)).toEqual([
		"A-L",
	]);
	const owner = project.config.itemById.get(101)!;
	const line = owner.production!.lines.find((line) => line.uid === 501)!;
	owner.production!.lines = owner.production!.lines.filter(
		(production) => production.uid !== line.uid,
	);
	owner.interval = [
		{
			uid: 801,
			intervalMs: 100,
			...(line.outcome ?? {
				type: "sequence",
				outcome: [],
			}),
			available: 2001,
		},
	];
	const filtered = await Effect.runPromise(
		graph.publishFx(project).pipe(
			Effect.flatMap((publishedGraph) =>
				publishedGraph.discoveryFx({
					kind: "operations",
					owner: "item:101",
					operationKinds: [
						"interval",
					],
					filter: {
						outcomeType: "space-reset",
						intervalSeconds: {
							gte: 0,
						},
						availableConditionUid: 2001,
					},
				}),
			),
		),
	);
	expect(filtered.operations.map((operation) => operation.kind)).toEqual([
		"interval",
	]);
});
