// @vitest-environment jsdom
// @vitest-environment jsdom
import {
	blockedProject,
	keyFn,
	mountCollectionsFn,
	readListFn,
} from "./YourGamesCollection.lifecycle.test/fixture";
import { act } from "react";

import { afterEach, expect, it, vi } from "vitest";
import {
	buttonByText,
	cleanupGameDirectorySelectorTests,
} from "./GameDirectorySelector.test/fixture";

afterEach(async () => {
	await cleanupGameDirectorySelectorTests();
	vi.restoreAllMocks();
});

it("binds invalid-row Dismiss to the exact canonical publication", async () => {
	const f = await mountCollectionsFn();
	await act(async () => keyFn("e"));
	const old = readListFn();
	f.replaceProjectsFn([
		{
			...blockedProject,
			title: "Replacement blocked source",
		},
	]);
	await act(async () => buttonByText(f.container, "Refresh").click());
	await vi.waitFor(() => expect(readListFn()).not.toBe(old));
	await act(async () => old.onDismissInvalidProjectFn?.(blockedProject.root));
	expect(f.dismissFn).not.toHaveBeenCalled();
	await act(async () => readListFn().onDismissInvalidProjectFn?.(blockedProject.root));
	await vi.waitFor(() =>
		expect(f.dismissFn).toHaveBeenCalledExactlyOnceWith(blockedProject.root),
	);
});
