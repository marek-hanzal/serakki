import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("returns the bad resource path and UID for create/edit without publishing a revision or resetting the Board", async () => {
	const notifyProjectChangedFn = vi.fn();
	const { ownership, port, repository } = await createMcpHarness(
		Effect.runPromise,
		notifyProjectChangedFn,
	);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: editorTestPayload.config,
			resources: editorTestPayload.resources,
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const artwork = {
		scale: 1,
		default: [
			"item-water",
			"water",
		],
	};
	for (const request of [
		{
			name: "create_item",
			input: {
				title: "Invalid overlay",
				artwork,
			},
		},
		{
			name: "edit_item",
			input: {
				itemUid: "water",
				revision: project.revision,
				patch: {
					artwork,
				},
			},
		},
	]) {
		const response = await client.callTool({
			name: request.name,
			arguments: jsonToolInputFn(request.input),
		});
		expect(response.isError).toBe(true);
		const content = response.content[0];
		if (content?.type !== "text") throw new Error("Missing rejection details.");
		expect(content.text).toContain("artwork.default.1");
		expect(content.text).toContain("resource water must be artwork");
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			project,
		);
	}
	expect(notifyProjectChangedFn).not.toHaveBeenCalled();
	const repaired = await client.callTool({
		name: "edit_item",
		arguments: jsonToolInputFn({
			itemUid: "water",
			revision: project.revision,
			patch: {
				artwork: {
					scale: 1,
					default: [
						"item-water",
					],
				},
			},
		}),
	});
	expect(repaired.isError).not.toBe(true);
	expect(notifyProjectChangedFn).toHaveBeenCalledExactlyOnceWith(project.projectId);
	expect(
		(await Effect.runPromise(repository.readProjectFx(project.projectId)))?.revision,
	).toBeGreaterThan(project.revision);
});
