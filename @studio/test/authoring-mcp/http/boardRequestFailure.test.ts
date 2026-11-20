import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	createMcpProjectFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it.each([
	false,
	true,
])(
	"reports pre-dispatch admission separately from uncertain transport failure (dispatch: %s)",
	async (dispatched) => {
		const boardCommandFx = vi.fn(() => Effect.fail(new Error("Transport unavailable.")));
		const { ownership, port, repository } = await createMcpHarness({
			boardCommandFx,
		});
		if (dispatched) {
			const project = await createMcpProjectFn(repository, {
				config: createJobTestConfig(),
				resources: [],
			});
			ownership.setProjectContextFn(project.projectId);
		}
		const client = await connectMcpClient(port);
		const response = await client.callTool({
			name: "board_command",
			arguments: {
				commands: [
					{
						id: "reset",
						type: "reset",
					},
				],
			},
		});
		expect(boardCommandFx).toHaveBeenCalledTimes(dispatched ? 1 : 0);
		expect(response.isError).toBe(true);
		expect(response.structuredContent).toMatchObject({
			status: "failed",
			executionStatus: dispatched ? "unknown" : "not_started",
			failure: {
				code: dispatched ? "transport" : "admission",
				cancellation: "not_requested",
			},
		});
	},
);
