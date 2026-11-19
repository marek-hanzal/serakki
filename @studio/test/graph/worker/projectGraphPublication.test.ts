import { Worker as NodeWorker } from "node:worker_threads";
import { Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createStudioGraphWorkerFx } from "~studio/graph/fx/createStudioGraphWorkerFx";
import type { GraphWorkerRequest } from "~studio/graph/type/GraphWorkerRequest";
import { readItemConnectionQueryFn } from "~studio/graph/fn/readItemConnectionQueryFn";
import { projectFn } from "../fx/createProjectGraphFx.test/fixtures";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { buildGraphWorkerFn } from "./projectGraph.worker.test/buildGraphWorker";

vi.mock("~studio/graph/worker/projectGraph.worker.ts?worker&url", () => ({
	default: "https://cdn.example/graph.worker.js",
}));

/** Only transport and a scheduling gate around the real clone are test-owned. */
class BundledWorker extends EventTarget implements Worker {
	onerror = null;
	onmessage = null;
	onmessageerror = null;
	readonly thread: NodeWorker;
	readonly sent: GraphWorkerRequest[] = [];
	readonly received: unknown[] = [];
	readonly ready: Promise<void>;
	readonly entered: Promise<void>;
	readonly exited: Promise<number>;

	constructor(code: string, gate?: SharedArrayBuffer) {
		super();
		this.thread = new NodeWorker(
			`
			const { parentPort, workerData } = require('node:worker_threads');
			globalThis.self = { postMessage: (data) => parentPort.postMessage({ kind: 'response', data }) };
			if (workerData.gate) {
				const gate = new Int32Array(workerData.gate);
				const clone = globalThis.structuredClone;
				let entered = false;
				globalThis.structuredClone = (value, options) => {
					if (!entered && value && Object.hasOwn(value, 'itemById')) {
						entered = true;
						parentPort.postMessage({ kind: 'entered' });
						Atomics.wait(gate, 0, 0);
					}
					return clone(value, options);
				};
			}
			import(workerData.module).then(() => {
				parentPort.on('message', (data) => self.onmessage({ data }));
				parentPort.postMessage({ kind: 'ready' });
			});
		`,
			{
				eval: true,
				workerData: {
					module: `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`,
					gate,
				},
			},
		);
		this.ready = new Promise((resolveFn) => {
			this.thread.on("message", (message) => {
				if (message.kind === "ready") resolveFn();
			});
		});
		this.entered = new Promise((resolveFn) => {
			this.thread.on("message", (message) => {
				if (message.kind === "entered") resolveFn();
			});
		});
		this.exited = new Promise((resolveFn) => this.thread.once("exit", resolveFn));
		this.thread.on("message", (message) => {
			if (message.kind !== "response") return;
			this.received.push(message.data);
			this.dispatchEvent(
				new MessageEvent("message", {
					data: message.data,
				}),
			);
		});
		this.thread.on("error", () => this.dispatchEvent(new Event("messageerror")));
	}

	postMessage(message: GraphWorkerRequest) {
		this.sent.push(message);
		this.thread.postMessage(message);
	}

	terminate() {
		void this.thread.terminate();
	}
}

it("terminates obsolete compilation before a replacement publication runs, using the real browser worker", async () => {
	const code = await buildGraphWorkerFn();
	const gate = new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT);
	const workers: BundledWorker[] = [];
	class PublicationWorker extends BundledWorker {
		constructor() {
			super(code, workers.length === 0 ? gate : undefined);
			workers.push(this);
		}
	}
	const scope = Effect.runSync(Scope.make());
	const controller = new AbortController();
	try {
		vi.stubGlobal("Worker", PublicationWorker);
		const owner = await Effect.runPromise(
			createStudioGraphWorkerFx().pipe(Effect.provideService(Scope.Scope, scope)),
		);
		const obsolete = workers[0];
		if (obsolete === undefined) throw new Error("Missing first worker.");
		await obsolete.ready;
		const project = projectFn(
			[],
			[
				101,
			],
		);
		requireConfigItem(project.config, 101).title = "A";
		const old = Effect.runPromise(owner.publishFx(project), {
			signal: controller.signal,
		}).then(
			() => "published",
			() => "cancelled",
		);
		// The thread is now inside the mandatory detached prepared-snapshot clone.
		// It cannot read cancellation messages; only termination can stop it here.
		await obsolete.entered;
		controller.abort();
		expect(await old).toBe("cancelled");
		const replacement = structuredClone(project);
		requireConfigItem(replacement.config, 101).title = "After";
		const current = Effect.runPromise(owner.publishFx(replacement).pipe(Effect.exit));
		await vi.waitFor(() =>
			expect(
				workers
					.flatMap((worker) => worker.sent)
					.filter((request) => request.kind === "publish"),
			).toHaveLength(2),
		);
		expect(workers).toHaveLength(2);
		await obsolete.exited;
		expect(Atomics.load(new Int32Array(gate), 0)).toBe(0);
		expect(obsolete.received).toEqual([]);
		const published = await current;
		if (!Exit.isSuccess(published)) throw new Error("Replacement publication failed.");
		const query = readItemConnectionQueryFn(101, "all");
		const first = await Effect.runPromise(published.value.queryFx(query));
		expect(first.nodes.find((node) => node.id === "item:101")?.title).toBe("After");
		expect(await Effect.runPromise(published.value.queryFx(query))).toEqual(first);
		expect(workers).toHaveLength(2);
		expect(workers[1]?.sent.filter((request) => request.kind === "publish")).toHaveLength(1);
	} finally {
		controller.abort();
		try {
			await Effect.runPromise(Scope.close(scope, Exit.void));
		} finally {
			vi.unstubAllGlobals();
			// Also clean up a broken baseline that did not retire the blocked worker.
			Atomics.store(new Int32Array(gate), 0, 1);
			Atomics.notify(new Int32Array(gate), 0);
			await Promise.all(workers.map((worker) => worker.thread.terminate()));
		}
	}
}, 30_000);
