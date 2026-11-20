import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import {
	StudioTestUids as U,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	readMcpReceiptTokenFn,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("renames an Artwork title and rejects a non-Artwork resource", async () => {
	const notify = vi.fn();
	const { client, project, repository, token } = await createMcpHarness({
		notifyProjectChangedFn: notify,
		project: studioTestPayload,
	});
	const rename = (argumentsValue: Record<string, unknown>) =>
		client.callTool({
			name: "rename_artwork",
			arguments: argumentsValue,
		});
	const response = await rename({
		artworkId: U.waterArtwork,
		title: "Water drop",
		token,
	});
	expect(response.isError).not.toBe(true);
	const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(saved?.resources.find(({ uid }) => uid === U.waterArtwork)?.title).toBe("Water drop");
	expect(notify).toHaveBeenCalledExactlyOnceWith(project.projectId);
	const rejected = await rename({
		artworkId: U.hero,
		title: "Water drop",
		token: readMcpReceiptTokenFn(response),
	});
	expect(rejected.isError).toBe(true);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(saved);
});
