import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, writeFile, mkdir, unlink, rmdir } from "node:fs/promises";
import { userInfo, tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

// Development snapshots only: reconstruct item placement, never restore runtime IDs, schedules, or partially spent Units.
const directory = dirname(fileURLToPath(import.meta.url));
const { values, positionals } = parseArgs({
	options: {
		reset: {
			type: "boolean",
		},
		port: {
			type: "string",
		},
		report: {
			type: "string",
		},
	},
	allowPositionals: true,
});
const name = positionals[0];
if (!name || !values.reset) {
	console.log(
		"argc mini-scenario <gallery|observatory|shrine-living|shrine-fire|cistern|mine-careful|library|castle> --reset [--port PORT] [--report PATH]\nResets the open Mini Board. Leaves the restored Hub frozen in Manual mode.",
	);
	process.exit(name ? 1 : 0);
}
assert.match(
	name,
	/^(gallery|observatory|shrine-living|shrine-fire|cistern|mine-careful|library|castle)$/u,
);
const records = (await readFile(join(directory, name + ".jsonl"), "utf8"))
	.trim()
	.split("\n")
	.map((line) => JSON.parse(line));
const [header, ...body] = records;
const spaces = [];
for (const record of body) {
	if (record.type === "space")
		spaces.push({
			...record,
			items: [],
		});
	else {
		assert.equal(record.type, "spawn_item");
		const space = spaces.find((s) => s.space === record.data.space);
		assert(space, "Item without Space header");
		const { space: ignored, ...item } = record.data;
		space.items.push(item);
	}
}
assert.equal(header.scenario, name);
assert.equal(header.currentSpace, 1);
const project = JSON.parse(await readFile(join(directory, "../game.json"), "utf8"));
const sourceItems = new Set();
for (const space of spaces) {
	const cells = new Set();
	if (space.space !== "backpack") {
		const assignment = project.start.spaces.find((s) => s.space === space.space);
		const template = project.templates.find((t) => t.uid === assignment?.templateUid);
		assert(
			template && template.width === space.width && template.height === space.height,
			"Board size drift: " + space.space,
		);
	}
	for (const item of space.items) {
		assert(
			Number.isInteger(item.x) &&
				Number.isInteger(item.y) &&
				item.x >= 0 &&
				item.y >= 0 &&
				item.x < space.width &&
				item.y < space.height,
		);
		const cell = item.x + "," + item.y;
		assert(!cells.has(cell), "Duplicate cell " + space.space + ":" + cell);
		cells.add(cell);
		sourceItems.add(item.itemUid);
	}
}
for (const uid of sourceItems) await readFile(join(directory, "../items", uid + ".json"), "utf8");
const endpoint =
	values.port === undefined
		? JSON.parse(
				await readFile(
					join(
						resolve(
							process.env.SERAKKI_DATA_ROOT ?? join(userInfo().homedir, ".serakki"),
						),
						"editor/runtime.json",
					),
					"utf8",
				),
			)
		: {
				port: Number(values.port),
			};
assert(Number.isInteger(endpoint.port) && endpoint.port > 0 && endpoint.port <= 65535);
if (endpoint.pid) process.kill(endpoint.pid, 0);
const url = `http://127.0.0.1:${endpoint.port}/api/mcp`;
const runId = randomUUID();
let sequence = 0;
const report = {
	scenario: name,
	status: "running",
	batches: [],
};
const reportPath = resolve(values.report ?? join(tmpdir(), `serakki-${name}-${runId}.json`));
const lockPath = "/tmp/serakki-mini-editor-content.lock";
let ownsLock = false;
let ownerWritten = false;
const interruption = new AbortController();
const interruptFn = (signal) => {
	if (interruption.signal.aborted) return;
	process.exitCode = signal === "SIGINT" ? 130 : 143;
	interruption.abort(new Error(`Scenario interrupted by ${signal}`));
	console.error(`Received ${signal}; stopping the scenario and releasing its lock.`);
};
async function tool(name, args = {}) {
	interruption.signal.throwIfAborted();
	// This local Editor endpoint is stateless. No automatic retry after dispatch.
	const response = await fetch(url, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
		},
		body: JSON.stringify({
			jsonrpc: "2.0",
			id: ++sequence,
			method: "tools/call",
			params: {
				name,
				arguments: args,
			},
		}),
		signal: AbortSignal.any([
			interruption.signal,
			AbortSignal.timeout(130000),
		]),
	});
	const raw = await response.text();
	assert(response.ok, `MCP HTTP ${response.status}: ${raw.slice(0, 400)}`);
	const payload = response.headers.get("content-type")?.includes("text/event-stream")
		? raw
				.split("\n")
				.filter((line) => line.startsWith("data: "))
				.map((line) => JSON.parse(line.slice(6)))
				.find((value) => value.id === sequence)
		: JSON.parse(raw);
	assert(payload && !payload.error, JSON.stringify(payload?.error ?? "Missing MCP response"));
	return payload.result;
}
async function batch(commands) {
	const request = commands.map((command) => ({
		id: runId + "-" + ++sequence,
		...command,
	}));
	const response = await tool("board_command", {
		commands: request,
	});
	const result = response.structuredContent;
	report.batches.push({
		commands: request,
		result,
		...(response.isError
			? {
					error: response.content,
				}
			: {}),
	});
	await writeFile(reportPath, JSON.stringify(report));
	interruption.signal.throwIfAborted();
	assert(!response.isError, JSON.stringify(response.content));
	assert.equal(result?.status, "success");
	assert.equal(result.executionStatus, "success");
	assert(
		result.steps.length === request.length && result.steps.every((s) => s.status === "success"),
	);
	assert.equal(result.screenshotPublicationErrors.length, 0);
	return result.steps.map((s) => s.result);
}
async function chunks(commands) {
	for (let i = 0; i < commands.length; i += 64) await batch(commands.slice(i, i + 64));
}
async function restore(space, actualSpace) {
	console.log("  Space", space.space, "—", space.items.length, "items");
	const [existing] = await batch([
		{
			type: "instances",
			data: {
				space: actualSpace,
			},
		},
	]);
	await chunks(
		existing.instances.map((item) => ({
			type: "remove_item",
			data: {
				itemId: item.itemId,
			},
		})),
	);
	await chunks(
		space.items.map((item) => ({
			type: "spawn_item",
			data: {
				...item,
				space: actualSpace,
			},
		})),
	);
}
async function click(itemUid, space) {
	const [snapshot] = await batch([
		{
			type: "instances",
			data: {
				space,
				itemUid,
			},
		},
	]);
	assert.equal(snapshot.instances.length, 1, "Expected one " + itemUid);
	await batch([
		{
			type: "enqueue_line",
			data: {
				ownerItemId: snapshot.instances[0].itemId,
			},
		},
		{
			type: "tick",
			data: {
				elapsedMs: 100,
			},
		},
	]);
}
process.on("SIGINT", interruptFn);
process.on("SIGTERM", interruptFn);
try {
	// Prove that evidence can be written before the first destructive Board command.
	await mkdir(dirname(reportPath), {
		recursive: true,
	});
	await writeFile(reportPath, JSON.stringify(report));
	const metadata = await tool("project_json");
	const opened = JSON.parse(metadata.content.find((c) => c.type === "text").text);
	assert(!metadata.isError, JSON.stringify(metadata.content));
	assert.equal(opened.projectId, "serakki-mini", "Open Serakki Mini first");
	const diskProject = JSON.parse(await readFile(join(directory, "../project.json"), "utf8"));
	assert.equal(
		opened.revision,
		diskProject.revision,
		"Editor/source revision drift: Refresh before loading",
	);
	assert.deepEqual(
		opened.config.start,
		project.start,
		"Editor/source drift: Refresh before loading",
	);
	interruption.signal.throwIfAborted();
	await mkdir(lockPath).catch(async (error) => {
		if (error.code !== "EEXIST") throw error;
		let details;
		try {
			const owner = JSON.parse(await readFile(join(lockPath, "owner.json"), "utf8"));
			const acquiredAt =
				typeof owner?.acquiredAtMs === "number" && Number.isFinite(owner.acquiredAtMs)
					? new Date(owner.acquiredAtMs).toISOString()
					: "unknown";
			details = `Owner: ${owner?.owner ?? "unknown"}\nTask: ${owner?.task ?? "unknown"}\nPID: ${owner?.pid ?? "unknown"}\nThread: ${owner?.threadId ?? "unknown"}\nAcquired: ${acquiredAt}`;
		} catch (cause) {
			details = `Owner metadata unavailable at ${join(lockPath, "owner.json")}: ${cause}`;
		}
		throw new Error(`Mini writer lock is already held: ${lockPath}\n${details}`);
	});
	ownsLock = true;
	await writeFile(
		join(lockPath, "owner.json"),
		JSON.stringify({
			owner: "Mini snapshot loader",
			runId,
			pid: process.pid,
			acquiredAtMs: Date.now(),
			task: name,
		}),
	);
	ownerWritten = true;
	console.log(header.title);
	await batch([
		{
			type: "mode",
			data: {
				mode: "manual",
			},
		},
		{
			type: "reset",
		},
	]);
	for (const space of spaces.filter((s) => s.space !== "backpack"))
		await restore(space, space.space);
	await click(header.starterPortalUid, 0);
	// Open the newly spawned bag to create its real owned Space, then replace its default contents.
	await click(header.backpackUid, header.currentSpace);
	const [inventory] = await batch([
		{
			type: "board",
			data: {},
		},
	]);
	assert(inventory.space !== header.currentSpace, "Backpack did not open");
	const backpack = spaces.find((s) => s.space === "backpack");
	await restore(backpack, inventory.space);
	await click(header.windowUid, inventory.space);
	const [board, state] = await batch([
		{
			type: "board",
			data: {},
		},
		{
			type: "instances",
			data: {},
		},
	]);
	assert.equal(board.space, header.currentSpace, "Backpack did not return to Hub");
	const normalize = (items) => items.map((i) => `${i.itemUid}:${i.x},${i.y}`).sort();
	for (const space of spaces) {
		const id = space.space === "backpack" ? inventory.space : space.space;
		const actual = state.instances
			.filter((i) => i.location.scope === "board" && i.location.space === id)
			.map((i) => ({
				itemUid: i.itemUid,
				...i.location.position,
			}));
		assert.deepEqual(
			normalize(actual),
			normalize(space.items),
			"Restored layout drift: " + space.space,
		);
	}
	report.status = "pass";
	report.currentSpace = board.space;
	report.backpackSpace = inventory.space;
	console.log("PASS — Hub / Manual;", sequence, "requests/commands. Report:", reportPath);
} catch (error) {
	report.status = interruption.signal.aborted ? "interrupted" : "failed";
	report.error = String(error);
	console.error(error);
	console.error(
		"Stopped without retry or cleanup reset. Inspect the partial Board. Report:",
		reportPath,
	);
	process.exitCode ??= 1;
} finally {
	try {
		await writeFile(reportPath, JSON.stringify(report));
	} finally {
		// Failure to save evidence must never strand our writer slot.
		if (ownsLock) {
			if (ownerWritten) {
				const owner = JSON.parse(await readFile(join(lockPath, "owner.json"), "utf8"));
				assert.equal(owner.runId, runId);
			}
			await unlink(join(lockPath, "owner.json")).catch((error) => {
				if (error.code !== "ENOENT") throw error;
			});
			await rmdir(lockPath);
		}
		process.off("SIGINT", interruptFn);
		process.off("SIGTERM", interruptFn);
	}
}
