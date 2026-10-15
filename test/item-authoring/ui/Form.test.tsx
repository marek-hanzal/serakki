import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import {
	editorTestResources,
	editorTestConfig,
} from "~test/project-authoring/support/editorTestPayload";

const state = vi.hoisted(() => {
	let project: ProjectPayloadSchema.Type | undefined;
	return {
		project,
	};
});

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => state.project,
}));

vi.mock("~/item-authoring/ui/useItemByUid", () => ({
	useItemByUid: () => undefined,
}));

vi.mock("~/item-authoring/ui/FormSession", () => ({
	FormSession: ({ initialItem }: { readonly initialItem: ItemSchema.Type }) =>
		createElement("outcome", null, JSON.stringify(initialItem)),
}));

import { Form } from "~/item-authoring/ui/Form";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const project: ProjectPayloadSchema.Type = {
	projectId: "editor-test",
	title: "Editor test",
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	revision: 0,
	config: prepareGameConfigFn(editorTestConfig),
	resources: editorTestResources,
};

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

describe("Form", () => {
	it("seeds a new form with the first project resource and preallocated UID", async () => {
		const uid = "draft-simple";
		state.project = project;
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () => {
			root.render(
				createElement(Form, {
					create: true,
					uid,
				}),
			);
		});
		const draft: unknown = JSON.parse(
			container.querySelector("outcome")?.textContent ?? "null",
		);
		expect(draft).toMatchObject({
			maxQueueSize: 1,
			lines: [],

			artwork: {
				scale: 1,
				default: [
					project.resources.find(({ type }) => type === "artwork")?.uid,
				],
			},

			uid,
		});
	});

	it("seeds asset entry-point defaults through the Common draft", async () => {
		state.project = project;
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () => {
			root.render(
				createElement(Form, {
					defaultTitle: "Selected Asset Name",
					create: true,
					resourceUid: "selected_asset-name",
					uid: "draft-with-selected-asset",
				}),
			);
		});
		const draft: unknown = JSON.parse(
			container.querySelector("outcome")?.textContent ?? "null",
		);
		expect(draft).toMatchObject({
			artwork: {
				scale: 1,
				default: [
					"selected_asset-name",
				],
			},
			uid: "draft-with-selected-asset",
			lines: [],
			title: "Selected Asset Name",
		});
	});
});
