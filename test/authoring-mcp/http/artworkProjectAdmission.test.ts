import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(async () => {
	vi.restoreAllMocks();
	await cleanupMcpHarnesses();
});

it("rejects closed and stale Artwork project contexts before either tool reads a resource", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const resourceRead = vi
		.spyOn(repository, "readResourceLocationFx")
		.mockImplementation(() =>
			Effect.die(new Error("Artwork resource lookup ran before project admission.")),
		);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const calls = [
		{
			name: "artwork_preview",
			arguments: {
				artworkId: "missing-artwork",
			},
		},
		{
			name: "artwork_atlas",
			arguments: {
				artworks: [
					{
						artworkId: "missing-artwork",
					},
				],
			},
		},
	];
	const expectRejected = async (message: string) => {
		for (const call of calls) {
			expect(await client.callTool(call)).toMatchObject({
				isError: true,
				content: [
					{
						type: "text",
						text: `Editor operation failed: ${message}`,
					},
				],
			});
		}
		expect(resourceRead).not.toHaveBeenCalled();
	};
	await expectRejected(
		"No editor project is currently open. Open a project in Serakki before using editor tools.",
	);
	ownership.setProjectContextFn("nonexistent-project");
	await expectRejected("The open editor project nonexistent-project no longer exists.");
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...editorTestConfig,
				meta: {
					...editorTestConfig.meta,
					id: "deleted-project",
				},
			},
			resources: [],
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(repository.deleteProjectFx(project.projectId));
	await expectRejected(`The open editor project ${project.projectId} no longer exists.`);
});
