import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";

import { readLineAuthoringFn } from "./support/readLineAuthoringFn";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { createJobTestConfig, jobTestResources } from "~test/production-job/support/jobTestConfig";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(async () => {
	vi.restoreAllMocks();
	await cleanupMcpHarnesses();
});

const setupFn = async () => {
	const notifyFn = vi.fn();
	const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, notifyFn);
	const config = createJobTestConfig();
	const first = {
		...config.items.forge.lines[0]!,
		default: true,
	};
	const projectId = "batch-lines";
	await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			resources: jobTestResources,
			config: {
				...config,
				meta: {
					...config.meta,
					id: projectId,
				},
				items: {
					...config.items,
					forge: {
						...config.items.forge,
						lines: [
							first,
						],
					},
					other: {
						...config.items.forge,
						uid: "other",
						lines: [
							{
								...first,
								uid: "other-line",
							},
						],
					},
				},
			},
		}),
	);
	ownership.setProjectContextFn(projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const readFn = async () => {
		const project = await Effect.runPromise(repository.readProjectFx(projectId));
		if (project === null) throw new Error("Missing fixture project");
		return project;
	};
	const callFn = (revision: number, operations: ReadonlyArray<unknown>) =>
		client.callTool({
			name: "edit_item_lines",
			arguments: jsonToolInputFn({
				revision,
				operations,
			}),
		});
	return {
		repository,
		notifyFn,
		readFn,
		callFn,
		first,
	};
};

it("rejects an entire batch before writing when a later operation or resulting item is invalid", async () => {
	const { repository, notifyFn, readFn, callFn, first } = await setupFn();
	const before = await readFn();
	const writeSpy = vi.spyOn(repository, "replaceConfigFx");
	const valid = {
		operation: "create",
		itemUid: "forge",
		line: {
			...readLineAuthoringFn(first),
			default: false,
		},
	};
	for (const invalid of [
		{
			operation: "create",
			itemUid: "other",
			line: {
				...readLineAuthoringFn(first),
				clock: true,
			},
		},
		{
			operation: "delete",
			itemUid: "other",
			lineUid: "missing",
		},
		{
			operation: "create",
			itemUid: "other",
			line: first,
		},
		{
			operation: "replace",
			itemUid: "other",
			lineUid: "other-line",
			line: {
				...first,
				uid: "wrong",
			},
		},
		{
			operation: "create",
			itemUid: "missing",
			line: readLineAuthoringFn(first),
		},
		{
			operation: "delete",
			itemUid: "forge",
			lineUid: "added",
		},
	]) {
		const response = await callFn(before.revision, [
			valid,
			invalid,
		]);
		expect(response.isError).toBe(true);
	}
	expect(
		(
			await callFn(before.revision - 1, [
				valid,
			])
		).isError,
	).toBe(true);
	expect(writeSpy).not.toHaveBeenCalled();
	expect(notifyFn).not.toHaveBeenCalled();
	expect(await readFn()).toEqual(before);
});

it("rejects all batch edits when a concurrent save overtakes its snapshot", async () => {
	const { repository, notifyFn, readFn, callFn, first } = await setupFn();
	const before = await readFn();
	vi.spyOn(repository, "readProjectFx").mockImplementationOnce(() =>
		Effect.gen(function* () {
			yield* repository.upsertItemFx({
				projectId: before.projectId,
				expectedRevision: before.revision,
				item: {
					...requireConfigItem(before.config, "other"),
					title: "Concurrent change",
				},
			});
			return before;
		}),
	);
	const response = await callFn(before.revision, [
		{
			operation: "create",
			itemUid: "forge",
			line: {
				...readLineAuthoringFn(first),
				default: false,
			},
		},
		{
			operation: "delete",
			itemUid: "other",
			lineUid: "other-line",
		},
	]);
	expect(response.isError).toBe(true);
	expect(notifyFn).not.toHaveBeenCalled();
	const winner = await readFn();
	expect(serializeGameConfigFn(winner.config)).toEqual({
		...serializeGameConfigFn(before.config),
		items: {
			...Object.fromEntries(before.config.itemById),
			other: {
				...requireConfigItem(before.config, "other"),
				title: "Concurrent change",
			},
		},
	});
});
