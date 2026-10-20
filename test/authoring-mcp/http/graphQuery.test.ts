import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { configFn, itemFn } from "~test/graph/fn/compileGraphFactsFn.test/fixtures";
import { graphTextFn } from "./graphQuery.test/fixture";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("binds HTTP graph snapshots to the active project and rejects cleared or deleted contexts", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	for (const projectId of [
		"graph-first",
		"graph-second",
	]) {
		const config = configFn({
			water: itemFn("water", {
				title: projectId,
			}),
		});
		await Effect.runPromise(
			repository.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				resources: [],
				config: {
					...config,
					meta: {
						...config.meta,
						id: projectId,
					},
				},
			}),
		);
	}
	ownership.setProjectContextFn("graph-first");
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const query = {
		query: "item:water",
	};
	const first = graphTextFn(
		await client.callTool({
			name: "graph_search",
			arguments: query,
		}),
	);
	expect(first.projectId).toBe("graph-first");
	expect(first.text).toContain("graph-first [item:water]");
	ownership.setProjectContextFn("graph-second");
	const second = graphTextFn(
		await client.callTool({
			name: "graph_search",
			arguments: query,
		}),
	);
	expect(second.projectId).toBe("graph-second");
	expect(second.text).toContain("graph-second [item:water]");
	expect(
		(
			await client.callTool({
				name: "graph_search",
				arguments: {
					...query,
					snapshotId: first.snapshotId,
				},
			})
		).isError,
	).toBe(true);
	ownership.clearProjectContextFn("graph-second");
	expect(
		(
			await client.callTool({
				name: "graph_search",
				arguments: query,
			})
		).isError,
	).toBe(true);
	ownership.setProjectContextFn("graph-second");
	await Effect.runPromise(repository.deleteProjectFx("graph-second"));
	expect(
		(
			await client.callTool({
				name: "graph_search",
				arguments: query,
			})
		).isError,
	).toBe(true);
});
