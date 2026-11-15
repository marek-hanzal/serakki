import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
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

it("reports the Material paths blocking resource deletion without changing the authoring token", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const resourceUid = U.waterArtwork;
	const config = {
		...studioTestPayload.config,
		materials: [
			...studioTestPayload.config.materials,
			...Array.from(
				{
					length: 20,
				},
				(_, index) => createTestMaterial(6001 + index, resourceUid, `surface-${index}`),
			),
		],
	};
	const project = await Effect.runPromise(
		repository.createProjectFx({
			config,
			resources: studioTestPayload.resources,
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
	const result = await client.callTool({
		name: "delete_resource",
		arguments: {
			resourceUid,
			token,
		},
	});
	expect(result.isError).toBe(true);
	expect(result.content[0]).toMatchObject({
		type: "text",
		text: expect.stringContaining('["materials",0,"artworkUid"]'),
	});
	expect(result.structuredContent).toEqual({
		code: "RESOURCE_IN_USE",
		paths: Array.from(
			{
				length: 20,
			},
			(_, index) => [
				"materials",
				index,
				"artworkUid",
			],
		),
		omittedPaths: 1,
	});
	expect(await readMcpProjectTokenFn(client)).toBe(token);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
});
