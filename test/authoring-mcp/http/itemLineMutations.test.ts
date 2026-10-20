import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";

import { readLineAuthoringFn } from "./support/readLineAuthoringFn";
import { Effect, Result } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { mutateItemLineFx } from "~/authoring-mcp/fx/mutateItemLineFx";
import { createJobTestConfig, jobTestResources } from "~test/production-job/support/jobTestConfig";
import { cleanupMcpHarnesses, createMcpHarness } from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

const setupFn = async () => {
	const notifyFn = vi.fn();
	const { repository } = await createMcpHarness(Effect.runPromise, notifyFn);
	const config = createJobTestConfig();
	const projectId = "line-mutations";
	await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...config,
				meta: {
					...config.meta,
					id: projectId,
				},
			},
			resources: jobTestResources,
		}),
	);
	const readFn = async () => {
		const project = await Effect.runPromise(repository.readProjectFx(projectId));
		if (project === null) throw new Error("Missing fixture project");
		return project;
	};
	return {
		repository,
		notifyFn,
		readFn,
		projectId,
	};
};

it("rejects a focused Line create when a concurrent save wins after its source snapshot was read", async () => {
	const { repository, notifyFn, readFn, projectId } = await setupFn();
	const snapshot = await readFn();
	const first = requireConfigItem(snapshot.config, "forge").lines[0]!;
	await Effect.runPromise(
		repository.upsertItemFx({
			projectId,
			expectedRevision: snapshot.revision,
			item: {
				...requireConfigItem(snapshot.config, "forge"),
				title: "Concurrent author edit",
			},
		}),
	);
	const winner = await readFn();
	const input: mutateItemLineFx.Command = {
		operation: "create",
		itemUid: "forge",
		revision: snapshot.revision,
		line: readLineAuthoringFn(first),
	};

	const result = await Effect.runPromise(
		mutateItemLineFx({
			input,
			project: snapshot,
			notifyProjectChangedFn: notifyFn,
		})
			.pipe(Effect.provideService(ProjectRepository, repository))
			.pipe(Effect.result),
	);
	expect(Result.isFailure(result)).toBe(true);
	if (Result.isFailure(result))
		expect(result.failure).toMatchObject({
			_tag: "EditorProjectRepositoryError",
			reason: "revision-conflict",
			operation: "replace-config",
		});
	expect((await readFn()).config).toEqual(winner.config);
	expect((await readFn()).revision).toBe(winner.revision);
	expect(notifyFn).not.toHaveBeenCalled();
});
