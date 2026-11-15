import { readFile } from "node:fs/promises";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import {
	StudioTestUids as U,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	readMcpProjectTokenFn,
	readMcpReceiptTokenFn,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("admits only Artwork title writes and rejects stale replays without changing bytes or references", async () => {
	const notify = vi.fn();
	const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, notify);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: studioTestPayload.config,
			resources: studioTestPayload.resources,
		}),
	);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const rename = (argumentsValue: Record<string, unknown>) =>
		client.callTool({
			name: "rename_artwork",
			arguments: argumentsValue,
		});
	ownership.setProjectContextFn(project.projectId);
	const input = {
		artworkId: U.waterArtwork,
		title: "Water drop",
		token: await readMcpProjectTokenFn(client),
	};
	const location = await Effect.runPromise(
		repository.readResourceLocationFx({
			projectId: project.projectId,
			resourceUid: input.artworkId,
		}),
	);
	if (location === null) throw new Error("Artwork source missing.");
	const beforeBytes = await readFile(location.path);
	const response = await rename(input);
	expect(response.isError).not.toBe(true);
	const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
	if (saved === null) throw new Error("Saved project missing.");
	expect(saved.revision).toBeGreaterThan(project.revision);
	expect(saved.config).toEqual(project.config);
	expect(saved.resources).toEqual(
		project.resources.map((resource) =>
			resource.uid === input.artworkId
				? {
						...resource,
						title: "Water drop",
					}
				: resource,
		),
	);
	expect(notify).toHaveBeenCalledExactlyOnceWith(project.projectId);
	await Effect.runPromise(repository.awaitIdleFx);
	for (const rejected of [
		input,
		{
			...input,
			artworkId: U.hero,
			token: readMcpReceiptTokenFn(response),
		},
	]) {
		expect((await rename(rejected)).isError).toBe(true);
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(saved);
	}
	expect(await readFile(location.path)).toEqual(beforeBytes);
});
