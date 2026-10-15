// @vitest-environment jsdom
import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useEditorResourceDeleteController } from "~/resource-authoring/ui/useEditorResourceDeleteController";
import type { deleteEditorResourceFx } from "~/resource-authoring/fx/deleteEditorResourceFx";

const lower = vi.hoisted(() => ({
	deleteFx: vi.fn<(props: Parameters<typeof deleteEditorResourceFx>[0]) => Effect.Effect<void>>(),
}));
vi.mock("~/resource-authoring/fx/deleteEditorResourceFx", () => ({
	deleteEditorResourceFx: lower.deleteFx,
}));
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runPromise: Effect.runPromise,
	},
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("pins one confirmed deletion and suppresses late navigation after its resource detail retires", async () => {
	let settleFn: (() => void) | undefined;
	const accepted = new Promise<void>((resolveFn) => {
		settleFn = resolveFn;
	});
	const departedFn = vi.fn(async () => undefined);
	const successorDepartedFn = vi.fn(async () => undefined);
	lower.deleteFx.mockImplementation((props) =>
		Effect.promise(async () => {
			await accepted;
			await props.onDeletedFn?.();
		}),
	);
	let controller: useEditorResourceDeleteController.Output | undefined;
	const Probe = (props: useEditorResourceDeleteController.Props) => {
		controller = useEditorResourceDeleteController(props);
		return null;
	};
	const host = document.createElement("div");
	const root = createRoot(host);
	const readControllerFn = () => {
		if (!controller) throw new Error("Missing mounted delete controller.");
		return controller;
	};
	const renderFn = async (
		resourceUid: string,
		canDelete: boolean,
		onDeletedFn: () => Promise<void>,
	) =>
		act(async () => {
			root.render(
				<Probe
					projectId="exact.project"
					expectedRevision={7}
					resourceUid={resourceUid}
					canDelete={canDelete}
					onDeletedFn={onDeletedFn}
				/>,
			);
		});
	try {
		await renderFn("first", true, departedFn);
		await act(async () => readControllerFn().openFn());
		let deletion: Promise<void> | undefined;
		await act(async () => {
			deletion = readControllerFn().confirmFn();
			void readControllerFn().confirmFn();
			readControllerFn().cancelFn();
		});
		expect(lower.deleteFx).toHaveBeenCalledExactlyOnceWith({
			projectId: "exact.project",
			expectedRevision: 7,
			resourceUid: "first",
			onDeletedFn: expect.any(Function),
		});
		expect(readControllerFn().deleting).toBe(true);
		expect(readControllerFn().confirming).toBe(true);
		await renderFn("successor", true, successorDepartedFn);
		await act(async () => {
			settleFn?.();
			await deletion;
		});
		expect(departedFn).not.toHaveBeenCalled();
		expect(successorDepartedFn).not.toHaveBeenCalled();
	} finally {
		settleFn?.();
		await act(async () => root.unmount());
	}
});

it("rechecks resource eligibility after confirmation opens and preserves a failed deletion for retry", async () => {
	const failure = new Error("Resource deletion rejected.");
	const departedFn = vi.fn(async () => undefined);
	lower.deleteFx.mockReturnValueOnce(Effect.die(failure)).mockImplementation((props) =>
		Effect.promise(async () => {
			await props.onDeletedFn?.();
		}),
	);
	let controller: useEditorResourceDeleteController.Output | undefined;
	const Probe = ({ canDelete }: { readonly canDelete: boolean }) => {
		controller = useEditorResourceDeleteController({
			projectId: "exact.project",
			expectedRevision: 7,
			resourceUid: "image",
			canDelete,
			onDeletedFn: departedFn,
		});
		return null;
	};
	const root = createRoot(document.createElement("div"));
	const readControllerFn = () => {
		if (!controller) throw new Error("Missing mounted delete controller.");
		return controller;
	};
	try {
		await act(async () => root.render(<Probe canDelete />));
		await act(async () => readControllerFn().openFn());
		await act(async () => root.render(<Probe canDelete={false} />));
		await act(async () => readControllerFn().confirmFn());
		expect(lower.deleteFx).not.toHaveBeenCalled();
		await act(async () => root.render(<Probe canDelete />));
		await act(async () => readControllerFn().confirmFn());
		expect(readControllerFn().error).toBe(failure);
		expect(readControllerFn().deleting).toBe(false);
		expect(readControllerFn().confirming).toBe(true);
		await act(async () => readControllerFn().confirmFn());
		expect(departedFn).toHaveBeenCalledOnce();
		expect(readControllerFn().error).toBeUndefined();
	} finally {
		await act(async () => root.unmount());
	}
});
