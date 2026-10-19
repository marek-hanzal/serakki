// @vitest-environment jsdom
import { mountIdentityRenameFn } from "./useProjectIdentityRenameController.test/fixture";
import { Cause, Effect } from "effect";
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { renameProjectIdentityFx } from "~/project-authoring/fx/renameProjectIdentityFx";

const lower = vi.hoisted(() => ({
	renameFx: vi.fn<(props: renameProjectIdentityFx.Props) => Effect.Effect<never, unknown>>(),
}));
vi.mock("~/project-authoring/fx/renameProjectIdentityFx", () => ({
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
	Cause.die(new Error("Rename defect")),
	Cause.interrupt(),
	composite,
])("retains the whole fatal Cause and releases identity admission: %s", async (cause) => {
	lower.renameFx.mockReturnValue(Effect.failCause(cause));
	const caughtFn = vi.fn();
	const diagnostic = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const f = await mountIdentityRenameFn("success", {
		onErrorFn: caughtFn,
	});
	try {
		await act(async () => f.readControllerFn().renameFn("project-two"));
		expect(caughtFn).toHaveBeenCalledWith(cause);
		expect(f.admission.isNavigationBlockedFn()).toBe(false);
	} finally {
		await f.unmountFn();
		diagnostic.mockRestore();
	}
});
it.each([
	Cause.interrupt(),
	composite,
])(
	"settles a retired Rename without contaminating a successor and reports only unexpected Cause: %s",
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
			await act(async () => {
				pending = f.readControllerFn().renameFn("project-two");
			});
			await act(async () =>
				f.router.navigate({
					href: "/desktop/studio/project-three/project/detail/general",
					ignoreBlocker: true,
				}),
			);
			await act(async () => {
				gate.resolve();
				await pending;
			});
			expect(f.readControllerFn().confirming).toBe(false);
			expect(f.readControllerFn().pending).toBe(false);
			expect(f.readControllerFn().error).toBeUndefined();
			expect(f.admission.isNavigationBlockedFn()).toBe(false);
			if (Cause.hasInterruptsOnly(cause)) expect(diagnostic).not.toHaveBeenCalled();
			else
				expect(diagnostic).toHaveBeenCalledExactlyOnceWith(
					"Retired project identity rename failed.",
					cause,
				);
			await act(async () => f.readControllerFn().openFn());
			expect(f.readControllerFn().confirming).toBe(true);
		} finally {
			gate.resolve();
			await pending;
			await f.unmountFn();
			diagnostic.mockRestore();
		}
	},
);
