import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { createProjectTestHarness } from "./support/createProjectTestHarness";
import { StudioTestUids } from "~test/project-authoring/support/studioTestPayload";
import { replaceProjectItemFn } from "~test/project-authoring/support/replaceProjectItemFn";

let closeFn: (() => Promise<void>) | undefined;
afterEach(async () => {
	await closeFn?.();
	closeFn = undefined;
});

it("reads accepted native publications as detached copies without trusting the disk revision alone", async () => {
	const harness = await createProjectTestHarness("serakki-snapshot-");
	closeFn = harness.close;
	const repository = await harness.openRepository();
	const created = await harness.createProject(repository);
	const readFn = async (owner = repository) => {
		const read = await Effect.runPromise(owner.readProjectSnapshotFx(created.projectId));
		if (read === null) throw new Error("Missing project publication.");
		return read;
	};
	const first = await readFn();
	expect(first.project).toEqual(created);
	requireConfigItem(first.project.config, StudioTestUids.water).title = "Caller mutation";
	const fresh = await readFn();
	expect(fresh.authoringToken).toBe(first.authoringToken);
	expect(fresh.project).toEqual(created);
	const committed = await Effect.runPromise(
		repository.replaceConfigFx(
			replaceProjectItemFn(created, {
				...requireConfigItem(created.config, StudioTestUids.water),
				title: "Committed",
			}),
		),
	);
	const next = await readFn();
	expect(next.authoringToken).not.toBe(first.authoringToken);
	expect(next.project.revision).toBe(committed.revision);
	expect(requireConfigItem(next.project.config, StudioTestUids.water).title).toBe("Committed");
	const root = await Effect.runPromise(repository.readProjectRootFx(created.projectId));
	if (root === null) throw new Error("Project root missing.");
	expect(first.root).toBe(root);
	expect(next.root).toBe(root);
	await Effect.runPromise(repository.awaitIdleFx);
	const target = join(root, "project.json");
	const file = JSON.parse(await readFile(target, "utf8"));
	file.config.items[StudioTestUids.water].title = "Same-marker replacement";
	await writeFile(target, JSON.stringify(file));
	await Effect.runPromise(repository.refreshProjectFx(created.projectId));
	const refreshed = await readFn();
	expect(refreshed.authoringToken).not.toBe(next.authoringToken);
	expect(refreshed.root).toBe(root);
	expect(refreshed.project.revision).toBe(committed.revision);
	expect(requireConfigItem(refreshed.project.config, StudioTestUids.water).title).toBe(
		"Same-marker replacement",
	);
	expect(requireConfigItem(next.project.config, StudioTestUids.water).title).toBe("Committed");
	await harness.closeRepository(repository);
	const reopened = await harness.openRepository();
	const reopenedRead = await readFn(reopened);
	expect(reopenedRead.project).toEqual(refreshed.project);
	expect(reopenedRead.authoringToken).not.toBe(refreshed.authoringToken);
});
