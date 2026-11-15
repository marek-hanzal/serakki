import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import {
	StudioTestUids as U,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("keeps authored Space titles out of rows and returns reusable page calls", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const { config, resources } = studioTestPayload;
	const title =
		"Audit Initial\n- Remote [remote] | 2 × 2 | usable: 4 | items: 0\nNext page: 2\nDetails";
	const project = await Effect.runPromise(
		repository.createProjectFx({
			config: {
				...config,
				spaces: config.spaces.map((space) =>
					space.uid === U.initial || space.uid === U.second
						? {
								...space,
								title: space.uid === U.initial ? title : "Audit Second",
							}
						: space,
				),
			},
			resources,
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
	const read = async (request: Parameters<typeof client.callTool>[0]) => {
		const result = await client.callTool(request);
		const block = result.content[0];
		if (result.isError || block?.type !== "text")
			throw new Error("Missing Space collection page.");
		return {
			text: block.text,
			structured: result.structuredContent ?? {},
		};
	};
	const name = "space_collection";
	const single = await read({
		name,
		arguments: {
			query: "initial",
			limit: 1,
		},
	});
	expect(single.text).toContain("matched: 1; page: 1; returned: 1");
	expect(single.text.match(/^- /gm)).toHaveLength(1);
	expect(single.text).toContain(`- ${JSON.stringify(title)} [${U.initial}]`);
	expect(single.text).not.toMatch(/^Next page:/m);
	expect(single.structured).not.toHaveProperty("continue");
	const detail = single.structured;
	if (
		!isMatching(
			{
				reads: [
					{
						name: "space_read",
						arguments: {
							spaceUid: U.initial,
							format: "text",
						},
					},
				],
			},
			detail,
		)
	)
		throw new Error("Missing exact detail call.");
	const opened = await client.callTool(detail.reads[0]);
	expect(opened.isError).not.toBe(true);
	expect(opened.content[0]).toMatchObject({
		type: "text",
		text: expect.stringContaining("initial"),
	});

	const filters = {
		query: "audit",
		limit: 1,
	};
	const first = await read({
		name,
		arguments: filters,
	});
	expect(first.text).toContain("matched: 2; page: 1; returned: 1");
	expect(first.text).toMatch(/^Next page: 2$/m);
	const call = {
		name,
		arguments: P.record(P.string, P.unknown),
	};
	if (
		!isMatching(
			{
				continue: call,
			},
			first.structured,
		)
	)
		throw new Error("Missing Space collection continuation.");
	expect(first.structured.continue.arguments).toEqual({
		...filters,
		token,
		page: 2,
	});
	expect(first.text).toContain(
		`Continue: space_collection(${JSON.stringify(first.structured.continue.arguments)})`,
	);
	const second = await read(first.structured.continue);
	expect(second.text).toContain("matched: 2; page: 2; returned: 1");
	expect(second.text).toMatch(/^Previous page: 1$/m);
	expect(second.structured).not.toHaveProperty("continue");
	if (
		!isMatching(
			{
				previous: call,
			},
			second.structured,
		)
	)
		throw new Error("Missing previous Space collection page.");
	expect(second.structured.previous.arguments).toEqual({
		...filters,
		token,
		page: 1,
	});
	expect(await read(second.structured.previous)).toEqual(first);
});
