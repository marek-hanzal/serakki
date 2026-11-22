import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import {
	createJobTestConfig,
	jobTestResources,
	JobTestUids as U,
} from "~test/production-job/support/jobTestConfig";
import { cleanupMcpHarnesses, createMcpHarness } from "./support/createMcpHarness";
import { toolJsonFn } from "./support/toolText";

afterEach(cleanupMcpHarnesses);

it("returns a reusable next-page call only while a later Item page has results", async () => {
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
	const readPage = async (request: Parameters<typeof client.callTool>[0]) =>
		toolJsonFn<Record<string, unknown>>(await client.callTool(request));

	const name = "item_collection";
	const filters = {
		query: "audit",
		limit: 1,
	};
	const empty = await readPage({
		name,
		arguments: {
			...filters,
			query: "qzxvvxzqz",
			page: 5,
		},
	});
	expect(empty).toMatchObject({
		total: 0,
		totalPages: 0,
		items: [],
	});
	expect(empty).not.toHaveProperty("next");
	expect(
		await readPage({
			name,
			arguments: {
				...filters,
				page: 5,
			},
		}),
	).not.toHaveProperty("next");

	const first = await readPage({
		name,
		arguments: filters,
	});
	expect(first).toMatchObject({
		total: 3,
		page: 1,
		totalPages: 3,
	});
	const call = {
		name,
		arguments: P.record(P.string, P.unknown),
	};
	if (
		!isMatching(
			{
				next: call,
			},
			first,
		)
	)
		throw new Error(`Missing next page call for ${name}.`);
	expect(first.next.arguments).toEqual({
		...filters,
		page: 2,
	});
	const second = await readPage(first.next);
	expect(second).toMatchObject({
		items: [
			{
				uid: U.tool,
			},
		],
	});
	if (
		!isMatching(
			{
				next: call,
			},
			second,
		)
	)
		throw new Error(`Missing last page call for ${name}.`);
	const last = await readPage(second.next);
	expect(last).toMatchObject({
		page: 3,
		items: [
			{
				uid: U.water,
			},
		],
	});
	expect(last).not.toHaveProperty("next");
});
