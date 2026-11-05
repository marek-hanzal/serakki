import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	readMcpProjectTokenFn,
	readMcpReceiptTokenFn,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("edits new-Space dimension defaults without resizing definitions, and guards startup membership by token", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const config = {
		...studioTestPayload.config,
		spaces: [
			...studioTestPayload.config.spaces,
			{
				...studioTestPayload.config.spaces[0]!,
				uid: "secondary",
				title: "Secondary room",
			},
		],
	};
	const created = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config,
			resources: studioTestPayload.resources,
		}),
	);
	ownership.setProjectContextFn(created.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const resized = await client.callTool({
		name: "edit_project_layout",
		arguments: {
			token: await readMcpProjectTokenFn(client),
			defaultSpaceSize: {
				width: 1,
				height: 1,
			},
		},
	});
	expect(resized.isError).not.toBe(true);
	const readFn = () => Effect.runPromise(repository.readProjectFx(created.projectId));
	const resizedProject = (await readFn())!;
	expect(resizedProject.config.spaces).toEqual(config.spaces);
	expect(resizedProject.config.meta.defaultSpaceSize).toEqual({
		width: 1,
		height: 1,
	});
	const assigned = await client.callTool({
		name: "set_start_space",
		arguments: {
			token: readMcpReceiptTokenFn(resized),
			spaceUid: "secondary",
		},
	});
	expect(assigned.isError).not.toBe(true);
	const assignedProject = (await readFn())!;
	expect(assignedProject.config.start.initialSpaceUids).toEqual([
		...config.start.initialSpaceUids,
		"secondary",
	]);
	expect(assignedProject.config.spaces).toEqual(config.spaces);
	const stale = await client.callTool({
		name: "remove_start_space",
		arguments: {
			token: readMcpReceiptTokenFn(resized),
			spaceUid: "secondary",
		},
	});
	expect(stale.isError).toBe(true);
	const missing = await client.callTool({
		name: "set_start_space",
		arguments: {
			token: readMcpReceiptTokenFn(assigned),
			spaceUid: "missing",
		},
	});
	expect(missing.isError).toBe(true);
	expect((await readFn())!.revision).toBe(assignedProject.revision);
	const removed = await client.callTool({
		name: "remove_start_space",
		arguments: {
			token: readMcpReceiptTokenFn(assigned),
			spaceUid: "secondary",
		},
	});
	expect(removed.isError).not.toBe(true);
	const final = (await readFn())!;
	expect(final.config.start).toEqual(config.start);
	expect(final.config.spaces).toEqual(config.spaces);
});
