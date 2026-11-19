// @vitest-environment jsdom

import { act } from "react";
import { afterEach, expect, it } from "vitest";
import { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";
import {
	cleanupProjectCatalogTests,
	renderProjectCatalog,
} from "~test/project-authoring/ui/ProjectCatalog.test/fixture";

afterEach(cleanupProjectCatalogTests);

it("keeps a schema-admitted exhausted project openable when its timestamp exceeds Date's range", async () => {
	const candidate = ProjectCandidateSchema.parse({
		type: "valid",
		ownership: "external",
		project: {
			projectId: "exhausted-project",
			title: "Exhausted project",
			version: {
				major: 1,
				minor: 0,
			},
			createdAtMs: 1,
			updatedAtMs: Number.MAX_SAFE_INTEGER,
		},
	});
	const { container, router, caughtFn } = await renderProjectCatalog({
		projects: [
			candidate,
		],
	});
	expect(caughtFn).not.toHaveBeenCalled();
	const card = container.querySelector<HTMLAnchorElement>('[data-ui="YourProjectsCardOpen"]');
	if (card === null) throw new Error("Exhausted project card is missing.");
	await act(async () => card.click());
	expect(router.state.location.pathname).toBe("/desktop/studio/exhausted-project");
	expect(caughtFn).not.toHaveBeenCalled();
});

it("opens an exact surrogate project identity without crashing or aliasing the Projects panel", async () => {
	const projectId = "\ud800";
	const projects = [
		projectId,
		"\ufffd",
	].map((id) =>
		ProjectCandidateSchema.parse({
			type: "valid",
			ownership: "external",
			project: {
				projectId: id,
				title: "Exact identity",
				version: {
					major: 1,
					minor: 0,
				},
				createdAtMs: 1,
				updatedAtMs: 1,
			},
		}),
	);
	const { container, router, caughtFn } = await renderProjectCatalog({
		projects,
	});
	expect(caughtFn).not.toHaveBeenCalled();
	const card = container.querySelector<HTMLAnchorElement>('[data-ui="YourProjectsCardOpen"]');
	if (card === null) throw new Error("Exact project card is missing.");
	await act(async () => card.click());
	expect(router.state.matches.at(-1)?.params).toMatchObject({
		projectId,
	});
	expect(caughtFn).not.toHaveBeenCalled();
});
