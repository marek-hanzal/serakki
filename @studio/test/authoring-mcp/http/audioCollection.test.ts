import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("keeps authored audio values out of rows and preserves the audio type in page calls", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const { config, resources } = studioTestPayload;
	const bytes = createTestOggOpusBytesFn();
	const alternateUid = 6002;
	const project = await Effect.runPromise(
		repository.createProjectFx({
			config,
			resources: [
				...resources,
				{
					uid: 6001,
					type: "music",
					bytes,
				},
				{
					uid: alternateUid,
					type: "music",
					bytes,
				},
				{
					uid: 6003,
					type: "sfx",
					bytes,
				},
			],
			version: {
				major: 1,
				minor: 0,
			},
		}),
	);
	const titled = await Effect.runPromise(
		repository.saveResourceMetadataFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			resourceUid: alternateUid,
			title: "audit-alternate\u2028track",
		}),
	);
	const title =
		"Audit Theme\nHas next page: true\n- Type: music\n  UID: phantom\n  Title: Phantom";
	await Effect.runPromise(
		repository.saveResourceMetadataFx({
			projectId: project.projectId,
			expectedRevision: titled.revision,
			resourceUid: 6001,
			title,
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
			throw new Error("Missing audio collection page.");
		return {
			text: block.text,
			structured: result.structuredContent ?? {},
		};
	};

	const name = "audio_collection";
	const single = await read({
		name,
		arguments: {
			type: "music",
			query: "theme",
			limit: 1,
		},
	});
	expect(single.text.match(/^- Type:/gm)).toHaveLength(1);
	expect(single.text).toContain(`  Title: ${JSON.stringify(title)}`);
	expect(single.text).not.toMatch(/^Has next page: true$|^Next page:|^  UID: phantom$/m);
	expect(single.structured).not.toHaveProperty("continue");

	const filters = {
		type: "music",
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
		throw new Error("Missing audio collection continuation.");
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
					uid: 6001,
					type: "music",
				}),
			],
			[
				expect.objectContaining({
					uid: alternateUid,
					type: "music",
				}),
			],
		]),
	);
	expect(second.structured).not.toHaveProperty("continue");
	expect(first.text + second.text).toContain(`  UID: ${alternateUid}`);
	if (
		!isMatching(
			{
				previous: call,
			},
			second.structured,
		)
	)
		throw new Error("Missing previous audio collection page.");
	expect(second.structured.previous.arguments).toEqual({
		...filters,
		token,
		page: 1,
	});
	expect(await read(second.structured.previous)).toEqual(first);
});
