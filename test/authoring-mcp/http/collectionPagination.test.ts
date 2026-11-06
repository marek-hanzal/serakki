import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import { createJobTestConfig, jobTestResources } from "~test/production-job/support/jobTestConfig";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("returns reusable Item and Artwork page calls only for existing result pages", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const base = createJobTestConfig();
	const { bytes } = jobTestResources[0];
	const project = await Effect.runPromise(
		repository.createProjectFx({
			config: {
				...base,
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
			resources: [
				...jobTestResources,
				{
					uid: "unused-first",
					type: "artwork",
					bytes,
				},
				{
					uid: "unused-second",
					type: "artwork",
					bytes,
				},
			],
			version: {
				major: 1,
				minor: 0,
			},
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const token = await readMcpProjectTokenFn(client);
	const readPage = async (request: Parameters<typeof client.callTool>[0]) => {
		const result = await client.callTool(request);
		const block = result.content[0];
		if (result.isError || block?.type !== "text") throw new Error("Missing collection page.");
		return {
			text: block.text,
			structured: result.structuredContent ?? {},
		};
	};

	for (const { name, filters, lastPage } of [
		{
			name: "item_collection",
			filters: {
				query: "audit",
				limit: 1,
			},
			lastPage: 3,
		},
		{
			name: "artwork_collection",
			filters: {
				query: "unused",
				filter: "unused",
				limit: 1,
			},
			lastPage: 2,
		},
	] as const) {
		const empty = await readPage({
			name,
			arguments: {
				...filters,
				query: "qzxvvxzqz",
				page: 5,
			},
		});
		expect(empty.text).toMatch(/^Total pages: 0$/m);
		expect(empty.text).toMatch(/^Has previous page: false$/m);
		expect(empty.text).not.toMatch(/^Previous page:/m);
		expect(empty.structured).not.toHaveProperty("previous");
		expect(empty.structured).not.toHaveProperty("continue");

		const outOfRange = await readPage({
			name,
			arguments: {
				...filters,
				page: 5,
			},
		});
		expect(outOfRange.text).toMatch(/^Has previous page: true$/m);
		expect(outOfRange.text).toMatch(new RegExp(`^Previous page: ${lastPage}$`, "m"));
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
			token,
			page: lastPage,
		});
		const last = await readPage(previous);
		expect(last.text).toMatch(new RegExp(`^Page: ${lastPage}$`, "m"));
		expect(last.text).toMatch(/^Returned (items|artwork): 1$/m);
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
			token,
			page: 2,
		});
		expect((await readPage(next)).text).toMatch(/^Page: 2$/m);
	}
});
