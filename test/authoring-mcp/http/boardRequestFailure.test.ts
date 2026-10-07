import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import type { BoardCommandRequestFailureSchema } from "~/editor-board/schema/BoardCommandRequestFailureSchema";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

const failures: BoardCommandRequestFailureSchema.Type[] = [
	{
		code: "admission",
		executionStatus: "not_started",
		cancellation: "not_requested",
		requestId: "native-admission",
		message: "Board navigation was blocked.",
	},
	{
		code: "timeout",
		executionStatus: "unknown",
		cancellation: "requested",
		requestId: "native-timeout",
		message: "Native timeout; cancellation is not confirmed.",
	},
];
it.each(failures)(
	"preserves $code request failure through HTTP without inventing step results",
	async (failure) => {
		const { ownership, port, repository } = await createMcpHarness(
			Effect.runPromise,
			undefined,
			undefined,
			() =>
				Effect.succeed({
					status: "failed",
					steps: [],
					screenshots: [],
					text: failure.message,
					failure,
				}),
		);
		const config = createJobTestConfig();
		await Effect.runPromise(
			repository.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				config,
				resources: [],
			}),
		);
		ownership.setProjectContextFn(config.meta.id);
		await Effect.runPromise(ownership.startLocalFx);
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
		expect(response.isError).toBe(true);
		expect(response.structuredContent).toEqual({
			status: "failed",
			executionStatus: failure.executionStatus,
			steps: [],
			screenshotPublicationErrors: [],
			failure,
		});
		expect(response.content.find((part) => part.type === "text")?.text).toContain(
			`Board execution status: ${failure.executionStatus}`,
		);
	},
);

it.each([
	false,
	true,
])(
	"reports pre-dispatch admission separately from uncertain transport failure (dispatch: %s)",
	async (dispatched) => {
		const boardCommandFx = vi.fn(() => Effect.fail(new Error("Transport unavailable.")));
		const { ownership, port, repository } = await createMcpHarness(
			Effect.runPromise,
			undefined,
			undefined,
			boardCommandFx,
		);
		if (dispatched) {
			const config = createJobTestConfig();
			await Effect.runPromise(
				repository.createProjectFx({
					version: {
						major: 1,
						minor: 0,
					},
					config,
					resources: [],
				}),
			);
			ownership.setProjectContextFn(config.meta.id);
		}
		await Effect.runPromise(ownership.startLocalFx);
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
		expect(response.content.find((part) => part.type === "text")?.text).toContain(
			`Board execution status: ${dispatched ? "unknown" : "not_started"}`,
		);
		expect(response.isError).toBe(true);
		expect(response.structuredContent).toMatchObject({
			status: "failed",
			executionStatus: dispatched ? "unknown" : "not_started",
			steps: [],
			screenshotPublicationErrors: [],
			failure: {
				code: dispatched ? "transport" : "admission",
				cancellation: "not_requested",
				message: expect.any(String),
			},
		});
	},
);

it.each([
	"admission",
	"timeout",
	"step_failure",
] as const)("does not present %s failures as successful Board reader output", async (kind) => {
	const message = `Original Board ${kind} error`;
	const { ownership, port, repository } = await createMcpHarness(
		Effect.runPromise,
		undefined,
		undefined,
		(_projectId, commands) =>
			Effect.succeed(
				kind === "step_failure"
					? {
							status: "failed",
							text: message,
							screenshots: [],
							steps: commands.map((command) => ({
								id: command.id,
								type: command.type,
								status: "failed" as const,
								error: message,
							})),
						}
					: {
							status: "failed",
							text: message,
							screenshots: [],
							steps: [],
							failure: {
								code: kind,
								executionStatus: kind === "admission" ? "not_started" : "unknown",
								cancellation: kind === "admission" ? "not_requested" : "requested",
								message,
							},
						},
			),
	);
	const config = createJobTestConfig();
	await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config,
			resources: [],
		}),
	);
	ownership.setProjectContextFn(config.meta.id);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	for (const name of [
		"board_snapshot",
		"runtime_snapshot",
		"runtime_instances_json",
		"line_status",
	]) {
		const response = await client.callTool({
			name,
			arguments:
				name === "line_status"
					? {
							ownerItemId: "live-owner",
						}
					: {},
		});
		expect(response.isError, name).toBe(true);
		expect(response.content.find((part) => part.type === "text")?.text, name).toContain(
			message,
		);
	}
});
