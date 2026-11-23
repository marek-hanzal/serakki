// @vitest-environment jsdom
import { useAtomValue } from "@effect/atom-react";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { prepareItemForSaveFn } from "~studio/item-authoring/fn/prepareItemForSaveFn";

import { createFixture, projectAtom } from "./useFormController.validation.test/fixture";

vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => {
		const project = useAtomValue(projectAtom);
		if (project === undefined) throw new Error("Missing submission project.");
		return project;
	},
}));
// Counts Item save-schema parses; each one runs the config-wide Item decision once.
vi.mock("~studio/item-authoring/fn/prepareItemForSaveFn", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("~studio/item-authoring/fn/prepareItemForSaveFn")>();
	return {
		prepareItemForSaveFn: vi.fn(original.prepareItemForSaveFn),
	};
});
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0).reverse()) await cleanupFn();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it("takes Save focus issues only from a Save the draft attempted", async () => {
	const fixture = await createFixture();
	cleanups.push(fixture.disposeFn);
	const readFn = fixture.readControllerFn;
	const prepareSpy = vi.mocked(prepareItemForSaveFn);
	fixture.onInvalidSectionFn.mockClear();
	await fixture.changeTitleFn("");
	fixture.setCanActFn(false);
	await act(async () => expect(await readFn().saveFn()).toBe(false));
	// A Save the form refuses to admit is no attempt: no issues, no focus and no section change.
	expect(readFn().submission).toEqual({
		attempt: 0,
		issues: [],
	});
	expect(readFn().validationIssues).toEqual([]);
	expect(fixture.onInvalidSectionFn).not.toHaveBeenCalled();
	fixture.setCanActFn(true);
	prepareSpy.mockClear();
	await act(async () => expect(await readFn().saveFn()).toBe(false));
	const title = expect.objectContaining({
		path: [
			"title",
		],
	});
	// The draft's one Save parse feeds live feedback, focus and the invalid-section request.
	expect(prepareSpy).toHaveBeenCalledOnce();
	expect(readFn().submission).toEqual({
		attempt: 1,
		issues: [
			title,
		],
	});
	expect(readFn().validationIssues).toBe(readFn().submission.issues);
	expect(fixture.onInvalidSectionFn).toHaveBeenCalledExactlyOnceWith(
		"identity",
		[
			"title",
		],
		undefined,
	);
	expect(fixture.writeFn).not.toHaveBeenCalled();
});
