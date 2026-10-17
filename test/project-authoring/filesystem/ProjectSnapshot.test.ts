import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import * as cloning from "~/project-authoring/fn/cloneProjectFn";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { createProjectTestHarness } from "./support/createProjectTestHarness";

let closeFn: (() => Promise<void>) | undefined;
afterEach(async () => {
	vi.restoreAllMocks();
	await closeFn?.();
	closeFn = undefined;
});

it("conditionally reads accepted native publications without copying or trusting the disk revision alone", async () => {
	const harness = await createProjectTestHarness("serakki-conditional-snapshot-");
	closeFn = harness.close;
	const repository = await harness.openRepository();
	const created = await harness.createProject(repository);
	const readFn = (known?: symbol) =>
		Effect.runPromise(repository.readProjectSnapshotFx(created.projectId, known));
	const first = await readFn();
	if (first?.status !== "changed") throw new Error("Missing initial publication.");
	expect(first.project).toEqual(created);
	requireConfigItem(first.project.config, "water").title = "Caller mutation";
	const clone = vi.spyOn(cloning, "cloneProjectFn");
	expect(await readFn(first.token)).toEqual({
		status: "unchanged",
		token: first.token,
	});
	expect(clone).not.toHaveBeenCalled();
	const fresh = await readFn();
	if (fresh?.status !== "changed") throw new Error("Missing detached publication.");
	expect(fresh.token).toBe(first.token);
	expect(fresh.project).toEqual(created);
	expect(clone).toHaveBeenCalledTimes(1);
	// Notes publication changes repository state, not the accepted Project/graph content.
	await Effect.runPromise(
		repository.createNoteFx({
			projectId: created.projectId,
			content: "Design note",
			itemUids: [
				"water",
			],
			resourceUids: [],
		}),
	);
	clone.mockClear();
	expect(await readFn(first.token)).toEqual({
		status: "unchanged",
		token: first.token,
	});
	expect(clone).not.toHaveBeenCalled();
	const committed = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: created.projectId,
			expectedRevision: created.revision,
			item: {
				...requireConfigItem(created.config, "water"),
				title: "Committed",
			},
		}),
	);
	const next = await readFn(first.token);
	if (next?.status !== "changed") throw new Error("Commit did not replace publication.");
	expect(next.token).not.toBe(first.token);
	expect(next.project.revision).toBe(committed.revision);
	expect(requireConfigItem(next.project.config, "water").title).toBe("Committed");
	const root = await Effect.runPromise(repository.readProjectRootFx(created.projectId));
	if (root === null) throw new Error("Project root missing.");
	await Effect.runPromise(repository.awaitIdleFx);
	const target = join(root, "project.json");
	const file = JSON.parse(await readFile(target, "utf8"));
	file.config.items.water.title = "Same-marker replacement";
	await writeFile(target, JSON.stringify(file));
	await Effect.runPromise(repository.refreshProjectFx(created.projectId));
	const refreshed = await readFn(next.token);
	if (refreshed?.status !== "changed") throw new Error("Refresh did not replace publication.");
	expect(refreshed.token).not.toBe(next.token);
	expect(refreshed.project.revision).toBe(committed.revision);
	expect(requireConfigItem(refreshed.project.config, "water").title).toBe(
		"Same-marker replacement",
	);
	expect(requireConfigItem(next.project.config, "water").title).toBe("Committed");
	await Effect.runPromise(repository.refreshProjectFx(created.projectId));
	const rematerialized = await readFn(refreshed.token);
	if (rematerialized?.status !== "changed")
		throw new Error("Unchanged Refresh must still be admitted by its reader.");
	expect(rematerialized.token).not.toBe(refreshed.token);
	expect(rematerialized.project).toEqual(refreshed.project);
	await harness.closeRepository(repository);
	const reopened = await harness.openRepository();
	const reopenedRead = await Effect.runPromise(
		reopened.readProjectSnapshotFx(created.projectId, rematerialized.token),
	);
	if (reopenedRead?.status !== "changed")
		throw new Error("Another repository must issue its own token.");
	expect(reopenedRead.project).toEqual(refreshed.project);
	expect(reopenedRead.token).not.toBe(rematerialized.token);
	await Effect.runPromise(reopened.deleteProjectFx(created.projectId));
	expect(
		await Effect.runPromise(
			reopened.readProjectSnapshotFx(created.projectId, reopenedRead.token),
		),
	).toBeNull();
});
