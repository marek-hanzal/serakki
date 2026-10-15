import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { detectPlatform } from "@tanstack/react-hotkeys";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ProjectIdentityRenameDialog } from "~/project-authoring/ui/ProjectIdentityRenameDialog";

import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

describe("ProjectIdentityRenameDialog", () => {
	it("requires a changed ID and submits the exact new package identity", async () => {
		const renameFn = vi.fn(async () => undefined);
		const project = {
			projectId: "project-old",
			title: "Old project",
			version: {
				major: 1,
				minor: 0,
			},
			createdAtMs: 1,
			updatedAtMs: 2,
			revision: 3,
			config: prepareGameConfigFn({
				...editorTestPayload.config,
				meta: {
					...editorTestPayload.config.meta,
					id: "project-old",
				},
			}),
			resources: editorTestResources,
		} satisfies ProjectPayloadSchema.Type;
		const controller = {
			cancelFn: vi.fn(),
			confirming: true,
			error: undefined,
			openFn: vi.fn(),
			pending: false,
			renameFn,
		};
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () => {
			root.render(
				createElement(
					TranslationTestProvider,
					undefined,
					createElement(ProjectIdentityRenameDialog, {
						controller,
						project,
					}),
				),
			);
		});

		const input = container.querySelector<HTMLInputElement>('input[name="projectId"]');
		const submit = Array.from(container.querySelectorAll("button")).find(
			(button) => button.textContent === "Rename project",
		);
		if (input === null || submit === undefined) throw new Error("Rename form missing.");
		await act(async () => submit.click());
		expect(renameFn).not.toHaveBeenCalled();
		expect(input.dataset.uiInvalid).toBe("true");

		const valueSetter = Object.getOwnPropertyDescriptor(
			HTMLInputElement.prototype,
			"value",
		)?.set;
		if (valueSetter === undefined) throw new Error("Native input setter missing.");
		await act(async () => {
			valueSetter.call(input, "project-new");
			input.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
		await act(async () => {
			input.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "s",
					code: "KeyS",
					bubbles: true,
					cancelable: true,
					metaKey: detectPlatform() === "mac",
					ctrlKey: detectPlatform() !== "mac",
				}),
			);
		});

		expect(renameFn).toHaveBeenCalledWith("project-new");

		await act(async () => {
			root.render(
				createElement(
					TranslationTestProvider,
					undefined,
					createElement(ProjectIdentityRenameDialog, {
						controller: {
							...controller,
							error: new ProjectRepositoryError({
								operation: "replace-config",
								message: "Editor project ID project-new is already open.",
							}),
						},
						project,
					}),
				),
			);
		});
		await act(
			() =>
				new Promise<void>((resolve) => {
					requestAnimationFrame(() => resolve());
				}),
		);

		expect(input.dataset.uiInvalid).toBe("true");
		expect(container.textContent).toContain("A project with this ID is already open.");
		expect(document.activeElement).toBe(input);
	});
});
