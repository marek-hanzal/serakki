import { afterEach, expect, it } from "vitest";

import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	createMcpProjectFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("rejects Refresh without an open project or a native Refresh capability", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const client = await connectMcpClient(port);
	expect(
		(
			await client.callTool({
				name: "refresh_project",
				arguments: {},
			})
		).isError,
	).toBe(true);
	const project = await createMcpProjectFn(repository, studioTestPayload);
	ownership.setProjectContextFn(project.projectId);
	const result = await client.callTool({
		name: "refresh_project",
		arguments: {},
	});
	expect(result.isError).toBe(true);
});
