// @vitest-environment jsdom
import { mountIdentityRenameFn } from "./useProjectIdentityRenameController.test/fixture";
import { Cause, Effect } from "effect";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { renameProjectIdentityFx } from "~studio/project-authoring/fx/renameProjectIdentityFx";

const lower = vi.hoisted(() => ({
	renameFx: vi.fn<(props: renameProjectIdentityFx.Props) => Effect.Effect<never, unknown>>(),
}));
vi.mock("~studio/project-authoring/fx/renameProjectIdentityFx", () => ({
	renameProjectIdentityFx: lower.renameFx,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
afterEach(() => lower.renameFx.mockReset());
const composite = Cause.combine(
	Cause.fail(
		new ProjectRepositoryError({
			operation: "replace-config",
			message: "Rejected.",
		}),
	),
	Cause.die(new Error("Rename defect")),
);
it.each([
	Cause.interrupt(),
	composite,
])(
	"settles an accepted Rename after unmount and reports only unexpected Cause: %s",
	async (cause) => {
		const gate = Promise.withResolvers<void>();
		lower.renameFx.mockReturnValue(
			Effect.promise(() => gate.promise).pipe(
				Effect.andThen(Effect.failCause(cause)),
				Effect.uninterruptible,
			),
		);
		const f = await mountIdentityRenameFn();
		const diagnostic = vi.spyOn(console, "error").mockImplementation(() => undefined);
		let pending: Promise<void> | undefined;
		try {
			try {
				await act(async () => {
					pending = f.readControllerFn().renameFn("project-two");
				});
				expect(lower.renameFx).toHaveBeenCalledOnce();
				expect(f.admission.isNavigationBlockedFn()).toBe(true);
			} finally {
				await f.unmountFn();
			}
			await act(async () => {
				gate.resolve();
				await pending;
			});
			expect(f.admission.isNavigationBlockedFn()).toBe(false);
			if (Cause.hasInterruptsOnly(cause)) expect(diagnostic).not.toHaveBeenCalled();
			else
				expect(diagnostic).toHaveBeenCalledExactlyOnceWith(
					"Retired project identity rename failed.",
					cause,
				);
		} finally {
			gate.resolve();
			await pending;
			diagnostic.mockRestore();
		}
	},
);
