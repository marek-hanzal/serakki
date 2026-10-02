import { Effect } from "effect";
import { expect, it } from "vitest";

import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";
import { createProjectTestHarness } from "./support/createProjectTestHarness";

it("preserves nonempty metadata for separator-only resource IDs across creation and rename", async () => {
	const sourceHarness = await createProjectTestHarness("serakki-audio-name-source-");
	try {
		const sourceRepository = await sourceHarness.openRepository();
		const sourceProject = await Effect.runPromise(
			sourceRepository.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				config: {
					...editorTestPayload.config,
					sfx: {
						events: {
							"job:started": "---",
						},
					},
				},
				resources: [
					...editorTestPayload.resources,
					{
						uid: "---",
						type: "sfx",
						bytes: createTestOggOpusBytesFn(),
					},
				],
			}),
		);
		expect(sourceProject.resources.find(({ uid }) => uid === "---")).toMatchObject({
			title: "---",
		});
		const named = await Effect.runPromise(
			sourceRepository.saveResourceMetadataFx({
				projectId: sourceProject.projectId,
				expectedRevision: sourceProject.revision,
				resourceUid: "---",
				title: "Authored source name",
			}),
		);
		expect(named.resources.find(({ uid }) => uid === "---")).toMatchObject({
			title: "Authored source name",
			type: "sfx",
		});
		expect(named.config.sfx?.events["job:started"]).toBe("---");
		await sourceHarness.closeRepository(sourceRepository);
		const reopened = await sourceHarness.openRepository();
		expect(
			(await Effect.runPromise(reopened.readProjectFx(named.projectId)))?.resources,
		).toEqual(named.resources);
	} finally {
		await sourceHarness.close();
	}
});
