import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { createProjectTestHarness } from "./support/createProjectTestHarness";
import { StudioTestUids } from "~test/project-authoring/support/studioTestPayload";

let closeFn: (() => Promise<void>) | undefined;
afterEach(async () => {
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
	requireConfigItem(first.project.config, StudioTestUids.water).title = "Caller mutation";
	expect(await readFn(first.token)).toEqual({
		status: "unchanged",
		token: first.token,
	});
	const fresh = await readFn();
	if (fresh?.status !== "changed") throw new Error("Missing detached publication.");
	expect(fresh.token).toBe(first.token);
	expect(fresh.project).toEqual(created);
	const committed = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: created.projectId,
			expectedRevision: created.revision,
			item: {
				...requireConfigItem(created.config, StudioTestUids.water),
				title: "Committed",
			},
		}),
	);
	const next = await readFn(first.token);
	if (next?.status !== "changed") throw new Error("Commit did not replace publication.");
	expect(next.token).not.toBe(first.token);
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
	const refreshed = await readFn(next.token);
	if (refreshed?.status !== "changed") throw new Error("Refresh did not replace publication.");
	expect(refreshed.token).not.toBe(next.token);
	expect(refreshed.root).toBe(root);
	expect(refreshed.project.revision).toBe(committed.revision);
	expect(requireConfigItem(refreshed.project.config, StudioTestUids.water).title).toBe(
		"Same-marker replacement",
	);
	expect(requireConfigItem(next.project.config, StudioTestUids.water).title).toBe("Committed");
	await harness.closeRepository(repository);
	const reopened = await harness.openRepository();
	const reopenedRead = await Effect.runPromise(
		reopened.readProjectSnapshotFx(created.projectId, refreshed.token),
	);
	// biome-ignore lint/plugin/review-if-heavy-block: The repository responses are narrowed separately at initial read, refresh and reopen to compare ownership tokens.
	if (reopenedRead?.status !== "changed")
		throw new Error("Another repository must issue its own token.");
	expect(reopenedRead.project).toEqual(refreshed.project);
	expect(reopenedRead.token).not.toBe(refreshed.token);
});
