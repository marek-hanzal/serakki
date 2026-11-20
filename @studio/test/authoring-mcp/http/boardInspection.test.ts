import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";

import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import { cleanupMcpHarnesses, createMcpHarness } from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("returns only the text representation of a Board receipt in text mode", async () => {
	const { client } = await createMcpHarness({
		boardCommandFx: (_projectId, commands) =>
			Effect.succeed({
				status: "success",
				steps: commands.map(({ id }) => ({
					id,
					type: "board" as const,
					status: "success" as const,
					result: {
						space: 1,
						text: "Board text",
					},
				})),
				text: '# Board command log\n\nID: "board"',
				screenshots: [],
			}),
		project: studioTestPayload,
	});
	const commands = [
		{
			id: "board",
			type: "board",
		},
	];
	const full = await client.callTool({
		name: "board_command",
		arguments: {
			commands,
		},
	});
	expect(full.isError).not.toBe(true);
	expect(full.structuredContent).toMatchObject({
		status: "success",
	});
	const text = await client.callTool({
		name: "board_command",
		arguments: {
			commands,
			response: "text",
		},
	});
	expect(text.isError).not.toBe(true);
	expect(text.structuredContent).toBeUndefined();
	expect(text.content).toEqual(full.content);
	expect(Buffer.byteLength(JSON.stringify(text))).toBeLessThan(
		Buffer.byteLength(JSON.stringify(full)),
	);
});
