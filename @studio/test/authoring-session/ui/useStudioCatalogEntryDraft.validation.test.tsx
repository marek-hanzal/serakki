// @vitest-environment jsdom
import { createMemoryHistory, createRootRoute, createRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { z } from "zod";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import type { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

const project: ProjectPayloadSchema.Type = {
	projectId: "catalogue-validation",
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	revision: 1,
	config: prepareGameConfigFn(studioTestConfig),
	resources: studioTestResources,
};
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => project,
}));
vi.mock("~studio/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
		canActFn: () => true,
		navigateFn: async () => undefined,
	}),
}));
vi.mock("~studio/authoring-session/ui/useStudioUnsavedChangesRegistration", () => ({
	useStudioUnsavedChangesRegistration: () => undefined,
}));
vi.mock("~studio/authoring-session/ui/useStudioDraftWrite", () => ({
	useStudioDraftWrite: () => Effect.runPromise,
}));
vi.mock("~studio/authoring-session/fx/readStudioProjectSourceFx", () => ({
	readStudioProjectSourceFx: () => Effect.succeed(project),
}));
vi.mock("~studio/project-authoring/fx/saveProjectConfigFx", () => ({
	saveProjectConfigFx: (props: saveProjectConfigFx.Props) => Effect.succeed(props.config),
}));

const EntrySchema = z.object({
	uid: z.number(),
	title: z.string().min(1),
	weight: z.number().min(0),
});
type Entry = z.infer<typeof EntrySchema>;

it("keeps Save issues live from the first failed Save until the draft is discarded", async () => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	const saved: Entry = {
		uid: 1,
		title: "Saved",
		weight: 1,
	};
	const location = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory(),
	}).state.location;
	const parseSpy = vi.spyOn(EntrySchema, "safeParse");
	let schema: z.ZodType<Entry> = EntrySchema;
	let draft: useStudioCatalogEntryDraft.Output<Entry> | undefined;
	const Probe = () => {
		draft = useStudioCatalogEntryDraft<Entry>({
			commandName: "entry",
			uid: saved.uid,
			isNew: false,
			fallback: saved,
			schema,
			readDefinitionFn: () => saved,
			replaceConfigFn: (current) => serializeGameConfigFn(current.config),
			listLocation: location,
			detailLocation: location,
			route: {
				paths: [],
				params: {},
			},
		});
		return null;
	};
	const readFn = () => {
		if (draft === undefined) throw new Error("Missing mounted catalogue draft.");
		return draft;
	};
	const pathsFn = () => readFn().validationIssues.map(({ path }) => path);
	const root = createRoot(document.createElement("div"));
	try {
		await act(async () => root.render(<Probe />));
		await act(async () =>
			readFn().editFn({
				title: "",
			}),
		);
		// Before a Save attempt an invalid draft shows nothing and is not parsed per edit.
		expect(readFn().validationIssues).toEqual([]);
		expect(parseSpy).not.toHaveBeenCalled();
		await act(async () => {
			expect(await readFn().saveFn()).toBe(false);
		});
		expect(pathsFn()).toEqual([
			[
				"title",
			],
		]);
		// The failed Save's own parse is both its record and the first live feedback.
		expect(parseSpy).toHaveBeenCalledOnce();
		expect(readFn().submission).toEqual({
			attempt: 1,
			issues: readFn().validationIssues,
		});
		expect(readFn().error).toBe("Check the form before saving.");
		await act(async () =>
			readFn().editFn({
				title: "Fixed",
			}),
		);
		expect(pathsFn()).toEqual([]);
		// An edit retires the attempt's issues for focus; its number stays.
		expect(readFn().submission).toEqual({
			attempt: 1,
			issues: [],
		});
		expect(readFn().error).toBeUndefined();
		await act(async () =>
			readFn().editFn({
				weight: -1,
			}),
		);
		expect(pathsFn()).toEqual([
			[
				"weight",
			],
		]);
		// Revalidation follows the draft value and schema, not unrelated renders.
		const parses = parseSpy.mock.calls.length;
		expect(parses).toBeGreaterThan(0);
		await act(async () => root.render(<Probe />));
		expect(parseSpy).toHaveBeenCalledTimes(parses);
		// A new (project-relative) schema rechecks the same draft.
		schema = EntrySchema.extend({
			weight: z.number(),
		});
		await act(async () => root.render(<Probe />));
		expect(pathsFn()).toEqual([]);
		schema = EntrySchema;
		await act(async () => root.render(<Probe />));
		expect(pathsFn()).toEqual([
			[
				"weight",
			],
		]);
		await act(async () => readFn().discardFn());
		await act(async () =>
			readFn().editFn({
				title: "",
			}),
		);
		expect(readFn().validationIssues).toEqual([]);
		await act(async () => {
			expect(await readFn().saveFn()).toBe(false);
		});
		await act(async () =>
			readFn().editFn({
				title: "Fixed",
			}),
		);
		await act(async () => {
			expect(await readFn().saveFn()).toBe(true);
		});
		// A successful Save ends the attempt: a new invalid edit shows nothing until the next Save.
		await act(async () =>
			readFn().editFn({
				title: "",
			}),
		);
		expect(readFn().validationIssues).toEqual([]);
		expect(readFn().submission).toEqual({
			attempt: 2,
			issues: [],
		});
	} finally {
		await act(async () => root.unmount());
		parseSpy.mockRestore();
		vi.unstubAllGlobals();
	}
});
