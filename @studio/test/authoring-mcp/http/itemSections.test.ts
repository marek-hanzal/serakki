import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it, vi } from "vitest";
import {
	cleanupMcpHarnesses,
	jsonToolInputFn,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";
import {
	ItemSectionTestUids as U,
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

it("edits initial Counter equipment and order without losing catalogue names, peers or autosaved values", async () => {
	const { before, beforeToken, client, repository, notifyFn, callFn, readFn } = await setupFn();
	const original = before.config.itemById.get(U.forge);
	const overview = await client.callTool({
		name: "item_read",
		arguments: {
			itemUid: U.forge,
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
					uid: P.number,
					title: P.string,
				}),
			},
			indexDocument,
		)
	)
		throw new Error("Expected a Counter index.");
	expect(indexDocument.value).toEqual([
		{
			uid: U.energy,
			title: "Energy",
		},
		{
			uid: U.peer,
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
						itemUid: U.forge,
						section: "counters",
						uid: P.number,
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
		itemUid: U.forge,
		token: beforeToken,
		section: "counters",
		uid: U.energy,
		value: counter,
	});
	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	const replacement = {
		...counter,
		initial: 4,
		max: undefined,
	};
	const created = {
		...counter,
		uid: U.newCounter,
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
				U.newCounter,
				U.peer,
				U.energy,
			],
		},
	]);
	expect(response.isError, textFn(response)).not.toBe(true);
	const receipt = receiptFn(response);
	expect(receipt.itemUids).toEqual([
		U.forge,
	]);
	expect(receipt.changes.map(({ uids }) => uids)).toEqual([
		[
			U.energy,
		],
		[
			U.newCounter,
		],
		[
			U.newCounter,
			U.peer,
			U.energy,
		],
	]);
	expect(writeSpy).toHaveBeenCalledOnce();
	expect(notifyFn).toHaveBeenCalledExactlyOnceWith(before.projectId);
	const after = await readFn();
	expect(receipt.token).not.toBe(beforeToken);
	expect(after.revision).toBeGreaterThan(before.revision);
	expect(after.config.itemById.get(U.forge)).toEqual({
		...original,
		counters: [
			created,
			original?.counters?.[1],
			replacement,
		],
	});
	expect(after.config.counters).toEqual(before.config.counters);
	expect(after.config.itemById.get(U.water)).toEqual(before.config.itemById.get(U.water));
	expect(after.config.itemById.get(U.tool)).toEqual(before.config.itemById.get(U.tool));
	const index = await client.callTool({
		name: "item_section_read",
		arguments: {
			itemUid: U.forge,
			section: "counters",
			view: "index",
		},
	});
	expect(index.isError, textFn(index)).not.toBe(true);
	expect(documentFn(index)).toEqual({
		itemUid: U.forge,
		section: "counters",
		view: "index",
		token: receipt.token,
		value: [
			{
				uid: U.newCounter,
				title: "Additional energy",
			},
			{
				uid: U.peer,
				title: "Peer",
			},
			{
				uid: U.energy,
				title: "Energy",
			},
		],
	});
	await Effect.runPromise(repository.awaitIdleFx);
	const root = await Effect.runPromise(repository.readProjectRootFx(before.projectId));
	if (root === null) throw new Error("Missing source root.");
	const saved = JSON.parse(await readFile(join(root, "project.json"), "utf8"));
	expect(saved.config.items[U.forge].counters).toEqual(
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
	expect(reloaded.config.itemById.get(U.forge)).toEqual(after.config.itemById.get(U.forge));
});

it("admits forward local references and removes bindings plus definitions in one final-candidate commit", async () => {
	const { before, beforeToken, client, repository, notifyFn, callFn, readFn } = await setupFn();
	const original = before.config.itemById.get(U.forge);
	const production = original?.production?.lines[0];
	const pulse = original?.interval?.[0];
	if (production === undefined || pulse === undefined) throw new Error("Missing fixture Lines.");
	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	const response = await callFn([
		{
			operation: "replace",
			section: "production.lines",
			value: {
				...production,
				runWhile: U.ready,
				runtimeMs: 2500,
			},
		},
		{
			operation: "create",
			section: "conditions",
			value: condition,
		},
		{
			operation: "replace",
			section: "interval",
			value: {
				...pulse,
				uid: U.interval,
				intervalMs: 2000,
			},
		},
		{
			operation: "create",
			section: "interval",
			value: {
				...pulse,
				uid: U.phase,
				intervalMs: 4000,
			},
		},
	]);
	expect(response.isError, textFn(response)).not.toBe(true);
	const receipt = receiptFn(response);
	const after = await readFn();
	expect(after.revision).toBeGreaterThan(before.revision);
	expect(receipt.token).not.toBe(beforeToken);
	expect(after.config.itemById.get(U.forge)).toMatchObject({
		production: {
			lines: [
				{
					...production,
					runWhile: U.ready,
					runtimeMs: 2500,
				},
			],
		},
		interval: [
			{
				uid: U.interval,
				intervalMs: 2000,
				type: "sequence",
				outcome: [],
			},
			{
				uid: U.phase,
				intervalMs: 4000,
				type: "sequence",
				outcome: [],
			},
		],
	});
	expect(after.config.itemById.get(U.water)).toEqual(before.config.itemById.get(U.water));
	expect(writeSpy).toHaveBeenCalledOnce();
	expect(notifyFn).toHaveBeenCalledOnce();
	const definition = await client.callTool({
		name: "item_section_read",
		arguments: {
			itemUid: U.forge,
			section: "production.lines",
			uid: production.uid,
		},
	});
	expect(documentFn(definition)).toEqual({
		itemUid: U.forge,
		token: receipt.token,
		section: "production.lines",
		uid: production.uid,
		value: {
			...production,
			runWhile: U.ready,
			runtimeMs: 2500,
		},
	});
	const removal = await callFn(
		[
			{
				operation: "delete",
				section: "conditions",
				uid: U.ready,
			},
			{
				operation: "replace",
				section: "production.lines",
				value: production,
			},
			{
				operation: "replace",
				section: "interval",
				value: {
					uid: U.interval,
					intervalMs: 2000,
					type: "sequence",
					outcome: [],
				},
			},
			{
				operation: "delete",
				section: "interval",
				uid: U.phase,
			},
		],
		receipt.token,
	);
	expect(removal.isError).not.toBe(true);
	const removed = await readFn();
	expect(removed.config.itemById.get(U.forge)).toEqual({
		...original,
		production: {
			...original?.production,
		},
		interval: [
			{
				uid: U.interval,
				intervalMs: 2000,
				type: "sequence",
				outcome: [],
			},
		],
	});
	expect(writeSpy).toHaveBeenCalledTimes(2);
	expect(notifyFn).toHaveBeenCalledTimes(2);
	expect(
		(
			await callFn([
				{
					operation: "delete",
					section: "counters",
					uid: U.energy,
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
	const withoutProductionRecipe = await readFn();
	expect(withoutProductionRecipe.revision).toBeGreaterThan(removed.revision);
	expect(withoutProductionRecipe.config.itemById.get(U.forge)?.production).toStrictEqual({
		lines: [],
	});
	expect(writeSpy).toHaveBeenCalledTimes(3);
});

it("replaces Interval timing without losing its Outcomes and rejects duplicate identities", async () => {
	const interval = {
		uid: U.interval,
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
			operation: "replace",
			section: "interval",
			value: {
				...interval,
				intervalMs: 2000,
			},
		},
	]);
	expect(updated.isError, textFn(updated)).not.toBe(true);
	const saved = await readFn();
	expect(saved.config.itemById.get(U.forge)?.interval).toEqual([
		{
			...interval,
			intervalMs: 2000,
		},
	]);
	const rejected = await callFn(
		[
			{
				operation: "create",
				section: "interval",
				value: interval,
			},
		],
		receiptFn(updated).token,
	);
	expect(rejected.isError).toBe(true);
	expect(textFn(rejected)).toContain("already exists");
	expect(await readFn()).toEqual(saved);
});

it("rejects invalid final references, capability violations, bounds, identity and ordering without partial publication", async () => {
	const { before, beforeToken, client, repository, notifyFn, callFn, readFn } = await setupFn();
	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	const production = before.config.itemById.get(U.forge)?.production?.lines[0];
	if (production === undefined) throw new Error("Missing Production.");
	const invalidBatches = [
		[
			{
				operation: "replace",
				section: "counters",
				value: {
					...counter,
					max: -1,
				},
			},
		],
		[
			{
				operation: "replace",
				section: "production.lines",
				value: {
					...before.config.itemById.get(U.forge)?.production?.lines[0],
					available: U.waterReady,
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
										itemUid: 999991,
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
					...before.config.itemById.get(U.forge)?.production?.lines[0],
					available: 1001,
				},
			},
			{
				operation: "delete",
				section: "conditions",
				uid: 1001,
			},
		],
		[
			{
				operation: "create",
				section: "interval.lines",
				value: {
					lineUid: 999992,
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
					uid: 999993,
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
					U.energy,
					U.energy,
				],
			},
		],
		[
			{
				operation: "order",
				section: "counters",
				uids: [
					U.energy,
				],
			},
		],
		[
			{
				operation: "replace",
				section: "counters",
				value: {
					...counter,
					max: 10,
				},
			},
			{
				operation: "replace",
				section: "production.lines",
				value: {
					...production,
					runtimeMs: -1,
				},
			},
		],
	];
	for (const operations of invalidBatches) {
		const response = await callFn([
			{
				operation: "replace",
				section: "counters",
				value: {
					...counter,
					max: 11,
				},
			},
			...operations,
		]);
		expect(response.isError, textFn(response)).toBe(true);
		expect(response.structuredContent ?? {}).not.toHaveProperty("token");
		expect(textFn(response)).toContain(String(U.forge));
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
	expect(textFn(invalidCounter)).toContain(`counters ${U.energy}`);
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
			itemUid: U.forge,
			section: "conditions",
			uid: U.ready,
		},
	});
	expect(missing.isError).toBe(true);
	expect(textFn(missing)).toContain(`${U.forge}, conditions ${U.ready}`);
	expect(writeSpy).not.toHaveBeenCalled();
	expect(notifyFn).not.toHaveBeenCalled();
});

it("keeps the accepted recipe evidence after later edits and excludes rejected stale writes", async () => {
	const { before, beforeToken, client, callFn, readFn } = await setupFn();
	const production = before.config.itemById.get(U.forge)?.production?.lines[0];
	if (production === undefined) throw new Error("Missing Production.");
	const replacement = {
		operation: "replace",
		section: "production.lines",
		value: {
			...production,
			runtimeMs: production.runtimeMs + 100,
		},
	};
	const input = {
		itemUid: U.forge,
		token: beforeToken,
		operations: [
			replacement,
		],
		publishEvidence: true,
	};
	const write = await client.callTool({
		name: "edit_item_sections",
		arguments: jsonToolInputFn(input),
	});
	expect(write.isError, textFn(write)).not.toBe(true);
	const { evidenceUri, token } = receiptFn(write);
	if (evidenceUri === undefined) throw new Error("Missing recipe evidence.");
	const accepted = await readFn();
	const committed = accepted.config.itemById.get(U.forge)?.production?.lines[0];
	const [resource] = (
		await client.readResource({
			uri: evidenceUri,
		})
	).contents;
	if (resource === undefined || !("text" in resource))
		throw new Error("Missing JSON recipe evidence.");
	expect(JSON.parse(resource.text)).toMatchObject({
		projectId: before.projectId,
		itemUid: U.forge,
		recipeUid: production.uid,
		previousRevision: before.revision,
		revision: accepted.revision,
		before: production,
		after: committed,
	});
	const newer = await callFn(
		[
			{
				...replacement,
				value: {
					...replacement.value,
					runtimeMs: replacement.value.runtimeMs + 200,
				},
			},
		],
		token,
	);
	expect(newer.isError, textFn(newer)).not.toBe(true);
	expect(receiptFn(newer).evidenceUri).toBeUndefined();
	const rejected = await client.callTool({
		name: "edit_item_sections",
		arguments: jsonToolInputFn({
			...input,
			token,
			operations: [
				{
					...replacement,
					value: {
						...replacement.value,
						runtimeMs: 0,
					},
				},
			],
		}),
	});
	expect(rejected.isError).toBe(true);
	expect(
		isMatching(
			{
				evidenceUri: P.string,
			},
			rejected.structuredContent,
		),
	).toBe(false);
	expect(
		(await client.listResources()).resources
			.filter(({ uri }) => uri.startsWith("serakki://recipe-edit/"))
			.map(({ uri }) => uri),
	).toEqual([
		evidenceUri,
	]);
	expect(
		(
			await client.readResource({
				uri: evidenceUri,
			})
		).contents,
	).toEqual([
		resource,
	]);
});
