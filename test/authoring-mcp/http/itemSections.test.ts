import { requireReactionLinesFn } from "~test/reaction/support/requireReactionLinesFn";
import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it, vi } from "vitest";
import { cleanupMcpHarnesses, readMcpProjectTokenFn } from "./support/createMcpHarness";
import {
	setupFn,
	counter,
	ruleSet,
	condition,
	documentFn,
	receiptFn,
	textFn,
} from "./itemSections.test/fixture";

afterEach(async () => {
	vi.restoreAllMocks();
	await cleanupMcpHarnesses();
});

it("edits exact local Counter identities and order without losing peers, fields or autosaved values", async () => {
	const { before, beforeToken, client, repository, notifyFn, callFn, readFn } = await setupFn();
	const original = before.config.itemById.get("forge");
	const overview = await client.callTool({
		name: "item_read",
		arguments: {
			itemUid: "forge",
			format: "text",
		},
	});
	expect(overview.isError, textFn(overview)).not.toBe(true);
	const structured = overview.structuredContent;
	if (
		!isMatching(
			{
				reads: P.array({
					name: P.union("item_section_read", "item_read"),
					arguments: P.record(P.string, P.unknown),
				}),
			},
			structured,
		)
	)
		throw new Error("Missing structured Item section calls.");
	expect(structured.reads).toEqual(
		[
			...textFn(overview).matchAll(/^- .* — (item_section_read|item_read)\((.+)\)$/gm),
		].map(([, name, args]) => ({
			name,
			arguments: JSON.parse(args),
		})),
	);
	const indexCall = structured.reads.find(
		({ name, arguments: args }) => name === "item_section_read" && args.section === "counters",
	);
	if (indexCall === undefined) throw new Error("Missing structured Counter index call.");
	const discovery = await client.callTool(indexCall);
	expect(discovery.isError, textFn(discovery)).not.toBe(true);
	const indexDocument = documentFn(discovery);
	if (
		!isMatching(
			{
				view: "index",
				value: P.array({
					uid: P.string,
					title: P.string,
				}),
			},
			indexDocument,
		)
	)
		throw new Error("Expected a Counter index.");
	expect(indexDocument.value).toEqual([
		{
			uid: "energy",
			title: "Energy",
		},
		{
			uid: "peer",
			title: "Peer",
		},
	]);
	const navigation = discovery.structuredContent;
	expect(navigation).toMatchObject({
		matches: indexDocument.value,
	});
	if (
		!isMatching(
			{
				reads: P.array({
					name: "item_section_read",
					arguments: {
						itemUid: "forge",
						section: "counters",
						uid: P.string,
					},
				}),
			},
			navigation,
		)
	)
		throw new Error("Missing Counter definition calls.");
	expect(navigation.reads.map(({ arguments: args }) => args.uid)).toEqual(
		indexDocument.value.map(({ uid }) => uid),
	);
	const read = await client.callTool(navigation.reads[0]);
	expect(documentFn(read)).toEqual({
		itemUid: "forge",
		token: beforeToken,
		section: "counters",
		uid: "energy",
		value: counter,
	});
	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	const replacement = {
		...counter,
		title: "Changed Energy",
		max: undefined,
	};
	const created = {
		...counter,
		uid: "new",
	};
	const response = await callFn([
		{
			operation: "replace",
			section: "counters",
			value: replacement,
		},
		{
			operation: "create",
			section: "counters",
			value: created,
		},
		{
			operation: "order",
			section: "counters",
			uids: [
				"new",
				"peer",
				"energy",
			],
		},
	]);
	expect(response.isError, textFn(response)).not.toBe(true);
	const receipt = receiptFn(response);
	expect(receipt).toEqual({
		status: "success",
		token: expect.any(String),
		itemUids: [
			"forge",
		],
		changes: [
			{
				operation: "replace",
				section: "counters",
				uids: [
					"energy",
				],
			},
			{
				operation: "create",
				section: "counters",
				uids: [
					"new",
				],
			},
			{
				operation: "order",
				section: "counters",
				uids: [
					"new",
					"peer",
					"energy",
				],
			},
		],
	});
	expect(writeSpy).toHaveBeenCalledOnce();
	expect(notifyFn).toHaveBeenCalledExactlyOnceWith(before.projectId);
	const after = await readFn();
	expect(receipt.token).not.toBe(beforeToken);
	expect(after.revision).toBeGreaterThan(before.revision);
	expect(after.config.itemById.get("forge")).toEqual({
		...original,
		counters: [
			created,
			original?.counters?.[1],
			replacement,
		],
	});
	expect(after.config.itemById.get("water")).toEqual(before.config.itemById.get("water"));
	expect(after.config.itemById.get("tool")).toEqual(before.config.itemById.get("tool"));
	const index = await client.callTool({
		name: "item_section_read",
		arguments: {
			itemUid: "forge",
			section: "counters",
			view: "index",
		},
	});
	expect(index.isError, textFn(index)).not.toBe(true);
	expect(documentFn(index)).toEqual({
		itemUid: "forge",
		section: "counters",
		view: "index",
		token: receipt.token,
		value: [
			{
				uid: "new",
				title: "Energy",
			},
			{
				uid: "peer",
				title: "Peer",
			},
			{
				uid: "energy",
				title: "Changed Energy",
			},
		],
	});
	await Effect.runPromise(repository.awaitIdleFx);
	const root = await Effect.runPromise(repository.readProjectRootFx(before.projectId));
	if (root === null) throw new Error("Missing source root.");
	const saved = JSON.parse(await readFile(join(root, "project.json"), "utf8"));
	expect(saved.config.items.forge.counters).toEqual(
		JSON.parse(
			JSON.stringify([
				created,
				original?.counters?.[1],
				replacement,
			]),
		),
	);
	const { project: reloaded } = await Effect.runPromise(
		repository.refreshProjectFx(before.projectId),
	);
	expect(reloaded.config.itemById.get("forge")).toEqual(after.config.itemById.get("forge"));
});

it("admits forward local references and removes bindings plus definitions in one final-candidate commit", async () => {
	const { before, beforeToken, client, repository, notifyFn, callFn, readFn } = await setupFn();
	const original = before.config.itemById.get("forge");
	const production = original?.production?.lines[0];
	const pulse = readTimerLinesFn(original ?? {}, "interval")?.[0];
	if (production === undefined || pulse === undefined) throw new Error("Missing fixture Lines.");
	const speed = {
		uid: "speed",
		title: "Speed",
		conditionUid: "ready",
		modifier: {
			type: "multiplier",
			multiplier: 0.5,
		},
	};
	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	const response = await callFn([
		{
			operation: "replace",
			section: "production.lines",
			value: {
				...production,
				available: "ready",
				runtimeMs: {
					...production.runtimeMs,
					influences: [
						speed,
					],
				},
			},
		},
		{
			operation: "create",
			section: "reactions",
			value: {
				uid: "reaction",
				title: "Reaction",
				conditionUid: "ready",
				lines: [
					{
						uid: "pulse",
						title: "Pulse",
						input: [],
						weight: 2,
					},
				],
			},
		},
		{
			operation: "create",
			section: "conditions",
			value: condition,
		},
		{
			operation: "configure",
			section: "production",
			maxQueueSize: 8,
		},
		{
			operation: "configure",
			section: "interval",
			intervalMs: 2000,
		},
		{
			operation: "replace",
			section: "interval.lines",
			value: {
				...pulse,
				uid: "pulse:interval",
				weight: 3,
			},
		},
		{
			operation: "configure",
			section: "lifetime",
			durationMs: 4000,
		},
		{
			operation: "create",
			section: "lifetime.lines",
			value: {
				...pulse,
				uid: "pulse:lifetime",
				weight: 4,
			},
		},
	]);
	expect(response.isError, textFn(response)).not.toBe(true);
	const receipt = receiptFn(response);
	const after = await readFn();
	expect(after.revision).toBeGreaterThan(before.revision);
	expect(receipt.token).not.toBe(beforeToken);
	expect(after.config.itemById.get("forge")).toMatchObject({
		production: {
			maxQueueSize: 8,
			defaultLineUid: production.uid,
			lines: [
				{
					...production,
					available: "ready",
					runtimeMs: {
						...production.runtimeMs,
						influences: [
							speed,
						],
					},
				},
			],
		},
		interval: {
			intervalMs: 2000,
			lines: [
				{
					uid: "pulse:interval",
					weight: 3,
				},
			],
		},
		lifetime: {
			durationMs: 4000,
			lines: [
				{
					uid: "pulse:lifetime",
					weight: 4,
				},
			],
		},
	});
	expect(requireReactionLinesFn(after.config.itemById.get("forge")?.reactions?.[0])[0].uid).toBe(
		"pulse",
	);
	expect(after.config.itemById.get("water")).toEqual(before.config.itemById.get("water"));
	expect(writeSpy).toHaveBeenCalledOnce();
	expect(notifyFn).toHaveBeenCalledOnce();
	const definition = await client.callTool({
		name: "item_section_read",
		arguments: {
			itemUid: "forge",
			section: "production.lines",
			uid: production.uid,
		},
	});
	expect(documentFn(definition)).toEqual({
		itemUid: "forge",
		token: receipt.token,
		section: "production.lines",
		uid: production.uid,
		value: {
			...production,
			available: "ready",
			runtimeMs: {
				...production.runtimeMs,
				influences: [
					speed,
				],
			},
		},
	});
	const removal = await callFn(
		[
			{
				operation: "delete",
				section: "conditions",
				uid: "ready",
			},
			{
				operation: "delete",
				section: "reactions",
				uid: "reaction",
			},
			{
				operation: "replace",
				section: "production.lines",
				value: production,
			},
			{
				operation: "delete",
				section: "interval.lines",
				uid: "pulse:interval",
			},
			{
				operation: "clear",
				section: "lifetime",
			},
		],
		receipt.token,
	);
	expect(removal.isError).not.toBe(true);
	const removed = await readFn();
	expect(removed.config.itemById.get("forge")).toEqual({
		...original,
		reactions: [],
		production: {
			...original?.production,
			maxQueueSize: 8,
		},
		interval: {
			intervalMs: 2000,
			lines: [],
		},
	});
	expect(writeSpy).toHaveBeenCalledTimes(2);
	expect(notifyFn).toHaveBeenCalledTimes(2);
	expect(
		(
			await callFn([
				{
					operation: "delete",
					section: "counters",
					uid: "energy",
				},
			])
		).isError,
	).toBe(true);
	expect(await readFn()).toEqual(removed);
	expect(writeSpy).toHaveBeenCalledTimes(2);

	const deleteDefault = await callFn(
		[
			{
				operation: "delete",
				section: "production.lines",
				uid: production.uid,
			},
		],
		receiptFn(removal).token,
	);
	expect(deleteDefault.isError, textFn(deleteDefault)).not.toBe(true);
	const withoutDefault = await readFn();
	expect(withoutDefault.revision).toBeGreaterThan(removed.revision);
	expect(withoutDefault.config.itemById.get("forge")?.production).toStrictEqual({
		maxQueueSize: 8,
		lines: [],
	});
	expect(writeSpy).toHaveBeenCalledTimes(3);
});

it("changes Interval timing without losing its Outputs and rejects Line edits on that branch", async () => {
	const interval = {
		type: "sequence",
		intervalMs: 1000,
		outcome: [
			{
				type: "time",
				time: 720,
			},
		],
	} satisfies IntervalSchema.Type;
	const { callFn, readFn } = await setupFn(interval);
	const updated = await callFn([
		{
			operation: "configure",
			section: "interval",
			intervalMs: 2000,
		},
	]);
	expect(updated.isError, textFn(updated)).not.toBe(true);
	const saved = await readFn();
	expect(saved.config.itemById.get("forge")?.interval).toEqual({
		...interval,
		intervalMs: 2000,
	});
	const rejected = await callFn(
		[
			{
				operation: "create",
				section: "interval.lines",
				value: {
					uid: "extra",
					title: "Extra",
					input: [],
					weight: 1,
				},
			},
		],
		receiptFn(updated).token,
	);
	expect(rejected.isError).toBe(true);
	expect(textFn(rejected)).toContain("Interval must use Lines");
	expect(await readFn()).toEqual(saved);
});

it("rejects invalid final references, capability violations, bounds, identity and ordering without partial publication", async () => {
	const { before, beforeToken, client, repository, notifyFn, callFn, readFn } = await setupFn();
	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	const bounds = {
		uid: "bounds",
		title: "Bounds",
		conditionUid: "condition:daytime",
		modifier: {
			type: "adjustment",
			adjust: 0.25,
		},
	};
	const production = before.config.itemById.get("forge")?.production?.lines[0];
	if (production === undefined) throw new Error("Missing Production.");
	const invalidBatches = [
		[
			{
				operation: "replace",
				section: "counters",
				value: {
					...counter,
					max: {
						base: 10,
						influences: [
							{
								...bounds,
								modifier: {
									type: "multiplier",
									multiplier: 0,
								},
							},
						],
					},
				},
			},
		],
		[
			{
				operation: "replace",
				section: "production.lines",
				value: {
					...before.config.itemById.get("forge")?.production?.lines[0],
					available: "ready",
				},
			},
		], // Exists only on water.
		[
			{
				operation: "create",
				section: "conditions",
				value: {
					...condition,
					root: {
						...ruleSet,
						children: [
							{
								type: "range",
								min: 1,
								not: false,
								query: {
									selector: {
										type: "item",
										itemUid: "missing-rule-item",
									},
									distance: "any",
								},
							},
						],
					},
				},
			},
		], // Embedded Rule references still require real target definitions.
		[
			{
				operation: "replace",
				section: "production.lines",
				value: {
					...before.config.itemById.get("forge")?.production?.lines[0],
					available: "condition:daytime",
				},
			},
			{
				operation: "delete",
				section: "conditions",
				uid: "condition:daytime",
			},
		],
		[
			{
				operation: "create",
				section: "interval.lines",
				value: {
					lineUid: "missing-line",
					weight: 1,
				},
			},
		],
		[
			{
				operation: "replace",
				section: "counters",
				value: {
					...counter,
					initial: 99,
				},
			},
		],
		[
			{
				operation: "replace",
				section: "counters",
				value: {
					...counter,
					uid: "missing",
				},
			},
		],
		[
			{
				operation: "create",
				section: "counters",
				value: counter,
			},
		],
		[
			{
				operation: "order",
				section: "counters",
				uids: [
					"energy",
					"energy",
				],
			},
		],
		[
			{
				operation: "order",
				section: "counters",
				uids: [
					"energy",
				],
			},
		],
		[
			{
				operation: "replace",
				section: "counters",
				value: {
					...counter,
					max: {
						base: 10,
						influences: [
							bounds,
						],
					},
				},
			},
			{
				operation: "replace",
				section: "production.lines",
				value: {
					...production,
					runtimeMs: {
						...production.runtimeMs,
						influences: [
							bounds,
						],
					},
				},
			},
		],
	];
	for (const operations of invalidBatches) {
		const response = await callFn([
			{
				operation: "configure",
				section: "production",
				maxQueueSize: 9,
			},
			...operations,
		]);
		expect(response.isError, textFn(response)).toBe(true);
		expect(response.structuredContent ?? {}).not.toHaveProperty("token");
		expect(textFn(response)).toContain("forge");
		expect(await readFn()).toEqual(before);
	}
	const invalidCounter = await callFn([
		{
			operation: "replace",
			section: "counters",
			value: {
				...counter,
				initial: 99,
			},
		},
	]);
	expect(textFn(invalidCounter)).toContain("counters energy");
	expect(textFn(invalidCounter)).toContain("initial");
	expect(invalidCounter).toMatchObject({
		isError: true,
		structuredContent: {
			code: "INVALID_TOOL_INPUT",
			issues: [
				expect.objectContaining({
					path: [
						"operations",
						0,
						"value",
						"initial",
					],
				}),
			],
			omittedIssues: 0,
		},
	});
	expect(await readMcpProjectTokenFn(client)).toBe(beforeToken);
	const missing = await client.callTool({
		name: "item_section_read",
		arguments: {
			itemUid: "forge",
			section: "conditions",
			uid: "ready",
		},
	});
	expect(missing.isError).toBe(true);
	expect(textFn(missing)).toContain("forge, conditions ready");
	expect(writeSpy).not.toHaveBeenCalled();
	expect(notifyFn).not.toHaveBeenCalled();
});
