// @vitest-environment jsdom

import { useParams } from "@tanstack/react-router";

import { Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./StudioSectionShortcuts.test/fixture";

vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		projectId: useParams({
			strict: false,
		}).projectId,
		title: "Edit",
	}),
}));
vi.mock("~studio/authoring-form/ui/useStudioItemSearchOptions", () => ({
	useStudioItemSearchOptions: () => ({
		items: new Map(),
		options: [],
		searchFn: () => [],
	}),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	vi.restoreAllMocks();
});
const path = "/studio/section-a/items/6101/detail/identity";
const pressEditFn = (target: HTMLElement = document.body) =>
	target.dispatchEvent(
		new KeyboardEvent("keydown", {
			key: "e",
			bubbles: true,
			cancelable: true,
		}),
	);

it("uses the current native Edit link after an Item replacement and releases it on departure", async () => {
	fixture = await createFixtureFn({
		initialPath: path,
	});
	const f = fixture;
	const successor = path.replace("/6101/", "/6102/");
	await f.navigateFn(successor);
	await act(async () => pressEditFn());
	expect(f.router.state.location.pathname).toBe(successor.replace("/detail/", "/form/"));
	await f.navigateFn("/outside");
	const navigate = vi.spyOn(f.router, "navigate");
	await act(async () => pressEditFn());
	expect(navigate).not.toHaveBeenCalled();
});

it.each([
	"input",
	"textarea",
] as const)("leaves E to a focused %s", async (tagName) => {
	fixture = await createFixtureFn({
		initialPath: path,
	});
	const field = document.body.appendChild(document.createElement(tagName));
	field.focus();
	const navigate = vi.spyOn(fixture.router, "navigate");
	await act(async () => pressEditFn(field));
	expect(navigate).not.toHaveBeenCalled();
	field.remove();
});
