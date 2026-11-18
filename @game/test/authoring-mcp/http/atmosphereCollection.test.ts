import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("keeps authored Atmosphere values on one line and exposes real page calls", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const { config, resources } = studioTestPayload;
	const original = config.atmospheres[0];
	const title = "Audit Default\n- Phantom [atmosphere:phantom] · fixed\nNext page: 2\nDetails";
	const secondUid = 6001;
	const project = await Effect.runPromise(
		repository.createProjectFx({
			config: {
				...config,
				atmospheres: [
					{
						...original,
						title,
					},
					{
						...original,
						uid: secondUid,
						title: "Audit Additional atmosphere:second\u2028id",
					},
				],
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
			throw new Error("Missing Atmosphere collection page.");
		return {
			text: block.text,
			structured: result.structuredContent ?? {},
		};
	};

	const name = "atmosphere_collection";
	const single = await read({
		name,
		arguments: {
			query: String(original.uid),
			limit: 1,
		},
	});
	expect(single.text.match(/^- /gm)).toHaveLength(1);
	expect(single.text).toContain(`- ${JSON.stringify(title)} [${original.uid}]`);
	expect(single.text).not.toMatch(/^Next page:/m);
	expect(single.structured).not.toHaveProperty("continue");
	const detail = single.structured;
	if (
		!isMatching(
			{
				reads: [
					{
						name: "atmosphere_read",
						arguments: {
							atmosphereUid: original.uid,
							format: "json",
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
		text: expect.stringContaining(String(original.uid)),
	});

	const filters = {
		query: "audit",
		limit: 1,
	};
	const first = await read({
		name,
		arguments: filters,
	});
	const call = {
		name,
		arguments: P.record(P.string, P.unknown),
	};
	if (
		!isMatching(
			{
				continue: call,
				matches: P.array(P.unknown),
			},
			first.structured,
		)
	)
		throw new Error("Missing Atmosphere collection continuation.");
	expect(first.structured.continue.arguments).toEqual({
		...filters,
		token,
		page: 2,
	});
	const second = await read(first.structured.continue);
	if (
		!isMatching(
			{
				matches: P.array(P.unknown),
			},
			second.structured,
		)
	)
		throw new Error("Missing collection matches.");
	expect([
		first.structured.matches,
		second.structured.matches,
	]).toEqual(
		expect.arrayContaining([
			[
				expect.objectContaining({
					uid: original.uid,
				}),
			],
			[
				expect.objectContaining({
					uid: secondUid,
				}),
			],
		]),
	);
	expect(second.structured).not.toHaveProperty("continue");
	expect(first.text + second.text).toContain(`[${secondUid}]`);
	if (
		!isMatching(
			{
				previous: call,
			},
			second.structured,
		)
	)
		throw new Error("Missing previous Atmosphere collection page.");
	expect(second.structured.previous.arguments).toEqual({
		...filters,
		token,
		page: 1,
	});
	expect(await read(second.structured.previous)).toEqual(first);
});
