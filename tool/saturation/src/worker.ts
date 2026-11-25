import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Effect } from "effect";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { EngineReadReplySchema } from "~/engine-worker/schema/EngineReadReplySchema";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import { RuntimeDiagnosticSchema } from "~/engine-worker/schema/RuntimeDiagnosticSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { openWorldFx } from "../../engine-run/src/world/fx/openWorldFx";
import { ScenarioSchema } from "./scenario/schema/ScenarioSchema";
import type { ReplySchema } from "./worker/schema/ReplySchema";

const [scenarioFile, addon] = process.argv.slice(2);
assert.ok(scenarioFile && addon);
const scenario = ScenarioSchema.parse(JSON.parse(readFileSync(scenarioFile, "utf8")));
const { binding, engine, fixture, readInstancesFn } = await Effect.runPromise(
	openWorldFx(scenario.world, scenario.seed, addon),
);
const tick = binding.encodeFn({
	op: Skb3.Command["simulation.advance"],
	payload: {
		steps: 1,
	},
});
const admitReplyFn = (bytes: Uint8Array) => {
	const { outcome } = NativeCommandReplySchema.parse(binding.decodeFn(bytes));
	if (outcome.kind === "error") throw new Error(JSON.stringify(outcome.error));
};

let frontier: {
	itemId: number;
	location: BoardLocationSchema.Type;
}[] = [];
let lastHolderId = 0;
let rootHolderId: number | undefined;
let world: NonNullable<ReplySchema.Type["world"]> = {
	spaces: 0,
	inventories: 0,
	inventoryDepth: 0,
	items: 0,
};
const workerRevisions = new Map<number, number>();

/* Prove that the second wave is owned by an Item inside the first Inventory.
 * The focused read returns only this root's branch while it is still shallow. */
const verifyNestingFn = (itemId: number) => {
	const { value } = EngineReadReplySchema.parse(
		binding.decodeFn(
			engine.query(
				binding.encodeFn({
					op: Skb3.Query["state.inspect"],
					payload: {
						focus: {
							kind: "item",
							itemId,
						},
					},
				}),
			),
		),
	);
	const tree = RuntimeDiagnosticSchema.parse(value);
	assert.equal(tree.kind, "item");
	const { ownedInventorySpaces, inventoryRootItems, jobs } = tree.value;
	assert.equal(jobs.length, 0);
	assert.equal(ownedInventorySpaces.length, 2);
	const child = ownedInventorySpaces.find(({ ownerItemId }) => ownerItemId === itemId);
	assert.equal(child?.spaceUid, fixture.inventoryUid);
	const nestedHolder = inventoryRootItems.find(
		({ itemUid, location }) => itemUid === fixture.holderUid && location.space === child?.space,
	);
	assert.ok(nestedHolder, "The root Inventory must contain a new holder.");
	const grandchild = ownedInventorySpaces.find(
		({ ownerItemId }) => ownerItemId === nestedHolder.id,
	);
	assert.equal(grandchild?.spaceUid, fixture.inventoryUid);
	assert.ok(frontier.some(({ location }) => location.space === grandchild?.space));
};

/* An immutable layout puts one holder on every Board. Only the newest Boards
 * need to be read in full. Older workers remain live and keep pulsing. */
const observeFn = () => {
	const { globalSpaces, itemsPerSpace } = scenario.world;
	const holders = readInstancesFn({
		itemUid: fixture.holderUid,
	});
	const spaces = new Set(holders.map(({ location }) => location.space)).size;
	assert.equal(spaces, world.spaces + globalSpaces, "Growth must add one Board per chain.");
	assert.equal(holders.length, spaces, "A Board must have exactly one holder.");
	frontier = holders.filter(({ itemId }) => itemId > lastHolderId);
	assert.equal(frontier.length, globalSpaces, "Each new Board must supply one holder.");
	lastHolderId = frontier.reduce((latest, { itemId }) => Math.max(latest, itemId), lastHolderId);
	rootHolderId ??= frontier[0]?.itemId;

	workerRevisions.clear();
	for (const { location } of frontier) {
		const workers = readInstancesFn({
			space: location.space,
			itemUid: fixture.workerUid,
		});
		assert.equal(workers.length, itemsPerSpace, "The new Board must have its configured workers.");
		for (const { itemId, revision } of workers) workerRevisions.set(itemId, revision);
	}
	world = {
		spaces,
		inventories: spaces - globalSpaces,
		inventoryDepth: spaces / globalSpaces - 1,
		items: world.items + frontier.length + workerRevisions.size,
	};
	if (world.inventoryDepth === 2 && rootHolderId !== undefined) verifyNestingFn(rootHolderId);
	return world;
};

const verifyPulsesFn = () => {
	let pulsedItems = 0;
	for (const { location } of frontier) {
		for (const { itemId, revision } of readInstancesFn({
			space: location.space,
			itemUid: fixture.workerUid,
		})) {
			const previous = workerRevisions.get(itemId);
			if (previous !== undefined && revision > previous) pulsedItems++;
		}
	}
	return pulsedItems;
};

process.once("disconnect", () => {
	engine.free();
});
process.on("message", (request: unknown) => {
	let details: Omit<ReplySchema.Type, "rssBytes" | "cpuMs"> = {};
	switch (request) {
		case "start": {
			admitReplyFn(
				engine.command(
					binding.encodeFn({
						op: Skb3.Command["game.start"],
						payload: {},
					}),
				),
			);
			break;
		}
		case "open": {
			assert.ok(frontier.length > 0, "No holders for the next stage.");
			for (const { itemId } of frontier)
				admitReplyFn(
					engine.command(
						binding.encodeFn({
							op: Skb3.Command["production.start"],
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: itemId,
								productionUid: fixture.recipeUid,
							},
						}),
					),
				);
			break;
		}
		case "tick": {
			const started = performance.now();
			const bytes = engine.command(tick);
			details = {
				tickMs: performance.now() - started,
			};
			admitReplyFn(bytes);
			break;
		}
		case "observe": {
			details = {
				world: observeFn(),
				jsHeapBytes: process.memoryUsage().heapUsed,
			};
			break;
		}
		case "verify": {
			details = {
				pulsedItems: verifyPulsesFn(),
				jsHeapBytes: process.memoryUsage().heapUsed,
			};
			break;
		}
		case "finish":
			engine.free();
			process.exit(0);
		default:
			throw new Error("Unknown saturation worker request.");
	}
	const { user, system } = process.cpuUsage();
	const reply: ReplySchema.Type = {
		...details,
		rssBytes: process.memoryUsage.rss(),
		cpuMs: (user + system) / 1000,
	};
	process.send?.(reply);
});
