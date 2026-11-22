import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import {
	createJobTestConfig,
	jobTestResources,
	JobTestUids as U,
} from "~test/production-job/support/jobTestConfig";
import { cleanupMcpHarnesses, createMcpHarness } from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("returns reusable Item page calls only for existing result pages and callable detail reads", async () => {
	const base = createJobTestConfig();
	const { client } = await createMcpHarness({
		project: {
			config: {
				...base,
				meta: {
					...base.meta,
					id: "collection-pagination",
				},
				items: Object.fromEntries(
					Object.entries(base.items).map(([uid, item]) => [
						uid,
						{
							...item,
							title: `Audit ${item.title}`,
						},
					]),
				),
			},
			resources: jobTestResources,
		},
	});
	const readPage = async (request: Parameters<typeof client.callTool>[0]) => {
		const result = await client.callTool(request);
		const block = result.content[0];
		if (result.isError || block?.type !== "text") throw new Error("Missing collection page.");
		return {
			text: block.text,
			structured: result.structuredContent ?? {},
		};
	};

	const name = "item_collection";
	const filters = {
		response: "compact",
		query: "audit",
		limit: 1,
	};
	const lastPage = 3;
	const empty = await readPage({
		name,
		arguments: {
			...filters,
			query: "qzxvvxzqz",
			page: 5,
		},
	});
	expect(empty.structured).not.toHaveProperty("previous");
	expect(empty.structured).not.toHaveProperty("continue");

	const outOfRange = await readPage({
		name,
		arguments: {
			...filters,
			page: 5,
		},
	});
	expect(outOfRange.structured).not.toHaveProperty("continue");
	const call = {
		name,
		arguments: P.record(P.string, P.unknown),
	};
	if (
		!isMatching(
			{
				previous: call,
			},
			outOfRange.structured,
		)
	)
		throw new Error(`Missing previous page call for ${name}.`);
	const previous = outOfRange.structured.previous;
	expect(previous.arguments).toEqual({
		...filters,
		page: lastPage,
	});
	const last = await readPage(previous);
	expect(last.structured).toMatchObject({
		matches: [
			{
				uid: U.water,
			},
		],
	});
	expect(last.structured).not.toHaveProperty("continue");

	const first = await readPage({
		name,
		arguments: filters,
	});
	expect(first.structured).not.toHaveProperty("previous");
	if (
		!isMatching(
			{
				continue: call,
			},
			first.structured,
		)
	)
		throw new Error(`Missing next page call for ${name}.`);
	const next = first.structured.continue;
	expect(next.arguments).toEqual({
		...filters,
		page: 2,
	});
	expect((await readPage(next)).structured).toMatchObject({
		matches: [
			{
				uid: U.tool,
			},
		],
	});

	// Generated reads carry no token or collection scope; strict read schemas reject any drift.
	const readFirstCallFn = (structured: unknown) => {
		if (
			!isMatching(
				{
					reads: P.array({
						name: P.string,
						arguments: P.record(P.string, P.unknown),
					}),
				},
				structured,
			) ||
			structured.reads[0] === undefined
		)
			throw new Error("Missing generated read call.");
		return structured.reads[0];
	};
	const detailRead = readFirstCallFn(first.structured);
	const indexRead = readFirstCallFn((await readPage(detailRead)).structured);
	const definitionRead = readFirstCallFn((await readPage(indexRead)).structured);
	await readPage(definitionRead);
	expect(
		[
			detailRead,
			indexRead,
			definitionRead,
		].map(({ name }) => name),
	).toEqual([
		"item_read",
		"item_section_read",
		"item_section_read",
	]);
});
