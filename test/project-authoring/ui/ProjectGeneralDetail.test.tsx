// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const identityRename = vi.hoisted(() => ({
	cancelFn: vi.fn(),
	confirming: false,
	error: undefined,
	openFn: vi.fn(),
	pending: false,
	renameFn: vi.fn(),
}));

vi.mock("~/project-authoring/ui/ProjectOverview", () => ({
	ProjectOverview: () => null,
}));

vi.mock("~/project-authoring/ui/useProjectIdentityRenameController", () => ({
	useProjectIdentityRenameController: () => identityRename,
}));

vi.mock("~/project-authoring/ui/ProjectIdentityRenameDialog", () => ({
	ProjectIdentityRenameDialog: () => null,
}));

vi.mock("~/ui/ui/LinkButton", () => ({
	LinkButton: ({
		children,
		...props
	}: Record<string, unknown> & {
		children?: ReactNode;
	}) => createElement("button", props, children),
}));
vi.mock("~/ui/ui/LinkButtonLink", () => ({
	LinkButtonLink: ({
		children,
		params,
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
				"data-to": to,
			},
			children,
		),
}));

import { ProjectGeneralDetail } from "~/project-authoring/ui/ProjectGeneralDetail";

import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
	identityRename.openFn.mockReset();
});

describe("ProjectGeneralDetail", () => {
	it("links each project capacity value to its exact detail section", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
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
			config: prepareGameConfigFn(editorTestPayload.config),
			resources: editorTestResources,
		} satisfies ProjectPayloadSchema.Type;

		await act(async () => {
			root.render(
				<TranslationTestProvider>
					<ProjectGeneralDetail project={project} />
				</TranslationTestProvider>,
			);
		});

		const links = Array.from(container.querySelectorAll<HTMLAnchorElement>("a"));
		expect(links).toHaveLength(1);
		expect(links.map((link) => link.dataset.to)).toEqual([
			"./project/detail/$sectionId",
		]);
		expect(links.map((link) => JSON.parse(link.dataset.params ?? "null"))).toEqual([
			{
				projectId: project.projectId,
				sectionId: "board",
			},
		]);
		const rename = Array.from(container.querySelectorAll("button")).find(
			(button) => button.textContent === "Rename",
		);
		if (rename === undefined) throw new Error("Project ID rename action missing.");
		await act(async () => rename.click());
		expect(identityRename.openFn).toHaveBeenCalledOnce();
	});
});
