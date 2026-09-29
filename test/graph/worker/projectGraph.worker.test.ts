import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { once } from "node:events";
import { resolve } from "node:path";
import { Worker } from "node:worker_threads";
import { gzipSync } from "node:zlib";
import { build } from "vite";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import { GraphQuerySchema } from "~/graph/schema/GraphQuerySchema";
import { readItemChainQueryFn } from "~/graph/fn/readItemChainQueryFn";
import { readItemConnectionQueryFn } from "~/graph/fn/readItemConnectionQueryFn";
import type { Project } from "~/project-authoring/type/Project";
import {
	adversarialConfigFn,
	configFn,
	itemFn,
	lineFn,
	outputFn,
} from "../fn/compileGraphFactsFn.test/fixtures";

const propertyFn = (value: unknown, key: string): unknown => {
	if (typeof value !== "object" || value === null) throw new Error("Expected an object.");
	return Reflect.get(value, key);
};

const firstNodeTitleFn = (value: unknown): unknown => {
	const nodes = propertyFn(value, "nodes");
	if (!Array.isArray(nodes)) throw new Error("Expected graph nodes.");
	return propertyFn(nodes[0], "title");
};

it("runs the browser-bundled DataScript worker with the same canonical answers as Node and bounded large graphs", async () => {
	const built = await build({
		configFile: false,
		logLevel: "silent",
		resolve: {
			alias: {
				"~": resolve("src"),
			},
		},
		build: {
			write: false,
			minify: true,
			lib: {
				entry: resolve("src/graph/worker/projectGraph.worker.ts"),
				formats: [
					"es",
				],
				fileName: "graph",
			},
		},
	});
	const bundle = Array.isArray(built) ? built[0] : built;
	if (!("output" in bundle)) throw new Error("Expected one browser worker bundle.");
	const chunk = bundle.output.find((output) => output.type === "chunk");
	if (chunk?.type !== "chunk") throw new Error("Missing browser worker entry.");
	// Only the worker message transport is adapted; execute the actual browser bundle unchanged.
	const worker = new Worker(
		`
		const { parentPort } = require('node:worker_threads');
		globalThis.self = { postMessage: (data) => parentPort.postMessage(data) };
		import(${JSON.stringify(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`)}).then(() => {
			parentPort.on('message', (data) => self.onmessage({ data }));
			parentPort.postMessage({ ready: true });
		});
	`,
		{
			eval: true,
		},
	);
	try {
		await once(worker, "message");
		const graph = await Effect.runPromise(createProjectGraphFx());
		const project: Project = {
			projectId: "parity",
			revision: 1,
			title: "Parity",
			version: {
				major: 1,
				minor: 0,
			},
			createdAtMs: 0,
			updatedAtMs: 0,
			resources: [],
			config: prepareGameConfigFn(adversarialConfigFn()),
		};
		let requestId = 0;
		let publicationId = 0;
		const publishFn = async (project: Project) => {
			const response = once(worker, "message");
			publicationId = ++requestId;
			worker.postMessage({
				kind: "publish",
				requestId: publicationId,
				project,
			});
			const message: unknown = (await response)[0];
			expect(propertyFn(message, "status")).toBe("published");
			expect(propertyFn(message, "projectId")).toBe(project.projectId);
			expect(propertyFn(message, "revision")).toBe(project.revision);
		};
		const requestFn = async (query: GraphQuerySchema.Type, target = publicationId) => {
			const response = once(worker, "message");
			worker.postMessage({
				kind: "query",
				requestId: ++requestId,
				publicationId: target,
				query,
			});
			const message: unknown = (await response)[0];
			if (propertyFn(message, "status") !== "success")
				throw new Error(String(propertyFn(message, "message")));
			expect(propertyFn(message, "publicationId")).toBe(target);
			return propertyFn(message, "result");
		};
		await publishFn(project);

		for (const query of [
			readItemConnectionQueryFn("A", "all"),
			readItemChainQueryFn("A"),
			GraphQuerySchema.parse({
				kind: "connections",
				from: "item:B",
				direction: "in",
				kinds: [
					"merge-target",
				],
			}),
			GraphQuerySchema.parse({
				kind: "path",
				from: "item:C",
				to: "space:7",
				maxDepth: 4,
				limit: 3,
			}),
			GraphQuerySchema.parse({
				kind: "node",
				from: "item:A",
			}),
		]) {
			expect(await requestFn(query)).toEqual(
				await Effect.runPromise(
					graph
						.publishFx(project)
						.pipe(Effect.flatMap((publishedGraph) => publishedGraph.queryFx(query))),
				),
			);
		}
		const changed = {
			...project,
			revision: 2,
			config: structuredClone(project.config),
		};
		requireConfigItem(changed.config, "A").title = "New revision";
		const nodeQuery = GraphQuerySchema.parse({
			kind: "node",
			from: "item:A",
		});
		const oldPublication = publicationId;
		await publishFn(changed);
		await expect(requestFn(nodeQuery, oldPublication)).rejects.toThrow("no longer current");
		expect(firstNodeTitleFn(await requestFn(nodeQuery))).toBe("New revision");
		requireConfigItem(changed.config, "A").title = "Same-marker replacement";
		await publishFn(changed);
		expect(firstNodeTitleFn(await requestFn(nodeQuery))).toBe("Same-marker replacement");

		const count = 2000;
		const config = configFn(
			Object.fromEntries(
				Array.from(
					{
						length: count,
					},
					(_, index) => {
						const uid = `item-${index}`;
						return [
							uid,
							itemFn(uid, {
								lines: Array.from(
									{
										length: 3,
									},
									(_, branch) =>
										lineFn(`${uid}-line-${branch}`, {
											outcome: outputFn(
												`item-${(index + branch + 1) % count}`,
											),
										}),
								),
							}),
						];
					},
				),
			),
		);
		const large = {
			...project,
			projectId: "large",
			config: prepareGameConfigFn(config),
		};
		const query = GraphQuerySchema.parse({
			kind: "traverse",
			from: "item:item-0",
			maxDepth: 12,
			maxExpansions: 20,
			limit: 10,
			timeoutMs: 5000,
		});
		await publishFn(large);
		const result = await requestFn(query);
		expect(Buffer.byteLength(chunk.code)).toBeLessThan(1024 * 1024);
		expect(gzipSync(chunk.code).byteLength).toBeLessThan(256 * 1024);
		expect(propertyFn(result, "edges")).toHaveLength(10);
		expect(propertyFn(result, "expansions")).toBeLessThanOrEqual(20);
		expect(propertyFn(result, "truncated")).toBe(true);
		expect(result).toEqual(
			await Effect.runPromise(
				graph
					.publishFx(large)
					.pipe(Effect.flatMap((publishedGraph) => publishedGraph.queryFx(query))),
			),
		);
		expect(await requestFn(query)).toEqual(result);
		// Capture an old traversal, publish same-marker content, then query the new reader.
		// Replies may arrive in any order; each must retain its own publication's facts.
		const oldId = ++requestId;
		const publishId = ++requestId;
		const newId = ++requestId;
		const messages = new Map<number, unknown>();
		const settled = new Promise<void>((resolveFn) => {
			const receiveFn = (message: unknown) => {
				const id = propertyFn(message, "requestId");
				if (
					typeof id !== "number" ||
					![
						oldId,
						publishId,
						newId,
					].includes(id)
				)
					return;
				messages.set(id, message);
				if (messages.size === 3) {
					worker.off("message", receiveFn);
					resolveFn();
				}
			};
			worker.on("message", receiveFn);
		});
		worker.postMessage({
			kind: "query",
			requestId: oldId,
			publicationId,
			query,
		});
		const replacement = structuredClone(large);
		requireConfigItem(replacement.config, "item-0").title = "Replacement during traversal";
		worker.postMessage({
			kind: "publish",
			requestId: publishId,
			project: replacement,
		});
		worker.postMessage({
			kind: "query",
			requestId: newId,
			publicationId: publishId,
			query: {
				kind: "node",
				from: "item:item-0",
			},
		});
		await settled;
		expect(propertyFn(messages.get(oldId), "status")).toBe("success");
		expect(propertyFn(messages.get(oldId), "publicationId")).toBe(publicationId);
		expect(propertyFn(messages.get(oldId), "result")).toEqual(result);
		expect(propertyFn(messages.get(publishId), "status")).toBe("published");
		expect(propertyFn(messages.get(newId), "publicationId")).toBe(publishId);
		expect(firstNodeTitleFn(propertyFn(messages.get(newId), "result"))).toBe(
			"Replacement during traversal",
		);
	} finally {
		await worker.terminate();
	}
}, 30_000);
