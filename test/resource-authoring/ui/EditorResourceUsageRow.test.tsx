// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("~/ui/ui/ButtonLink", () => ({
	ButtonLink: ({
		children,
		params,
		search,
		to,
		...props
	}: Record<string, unknown> & {
		children?: ReactNode;
	}) =>
		createElement(
			"a",
			{
				...props,
				"data-params": JSON.stringify(params),
				"data-search": JSON.stringify(search),
				"data-to": to,
			},
			children,
		),
}));

import { EditorResourceUsageRow } from "~/resource-authoring/ui/EditorResourceUsageRow";
import type { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";

import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const project = {
	projectId: "project-one",
	title: "Project one",
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 2,
	revision: 3,
	config: prepareGameConfigFn({
		...editorTestPayload.config,
		resources: {
			hero: "hero",
			"avatar-03": "avatar-three",
		},
	}),
	resources: editorTestResources,
} satisfies ProjectPayloadSchema.Type;

const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

const renderUsage = async (usage: readGameResourceUsagesFn.Usage) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	await act(async () =>
		root.render(
			<EditorResourceUsageRow
				dataUi="Usage"
				project={project}
				usage={usage}
			/>,
		),
	);
	const link = container.querySelector<HTMLAnchorElement>("a");
	if (link === null) throw new Error("Expected a routed artwork usage.");
	return link;
};

describe("EditorResourceUsageRow", () => {
	it("opens the project Artwork icon usage in General rather than Images", async () => {
		const icon = await renderUsage({
			owner: "project",
			ownerLabel: "Project",
			resourceUid: "preview-art",
			resourceType: "artwork",
			roleLabel: "Preview icon",
			path: [
				"resources",
				"icon",
			],
		});
		expect(JSON.parse(icon.dataset.params ?? "null")).toEqual({
			projectId: project.projectId,
			sectionId: "general",
		});
		expect(JSON.parse(icon.dataset.search ?? "null")).toEqual({});
	});

	it("opens project hero and avatar usages in their exact Images destination", async () => {
		const hero = await renderUsage({
			owner: "project",
			ownerLabel: "Project",
			path: [
				"resources",
				"hero",
			],
			resourceUid: "hero",
			resourceType: "image",
			roleLabel: "Hero",
		});
		expect(JSON.parse(hero.dataset.params ?? "null")).toEqual({
			projectId: project.projectId,
			sectionId: "images",
		});
		expect(JSON.parse(hero.dataset.search ?? "null")).toEqual({});

		const avatar = await renderUsage({
			owner: "project",
			ownerLabel: "Project",
			path: [
				"resources",
				"avatar-03",
			],
			resourceUid: "avatar-three",
			resourceType: "image",
			roleLabel: "Avatar 3",
		});
		expect(JSON.parse(avatar.dataset.params ?? "null")).toEqual({
			projectId: project.projectId,
			sectionId: "images",
		});
		expect(JSON.parse(avatar.dataset.search ?? "null")).toEqual({
			avatar: 2,
		});
	});
});
