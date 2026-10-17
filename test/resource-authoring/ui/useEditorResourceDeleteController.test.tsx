// @vitest-environment jsdom
import { Cause, Effect } from "effect";
import { act, Component, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useEditorResourceDeleteController } from "~/resource-authoring/ui/useEditorResourceDeleteController";
import type { deleteEditorResourceFx } from "~/resource-authoring/fx/deleteEditorResourceFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

const lower = vi.hoisted(() => ({
	deleteFx:
		vi.fn<
			(props: Parameters<typeof deleteEditorResourceFx>[0]) => Effect.Effect<void, unknown>
		>(),
}));
vi.mock("~/resource-authoring/fx/deleteEditorResourceFx", () => ({
	deleteEditorResourceFx: lower.deleteFx,
}));
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runPromiseExit: Effect.runPromiseExit,
		runSync: Effect.runSync,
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
		expect(readControllerFn().deleting).toBe(false);
		expect(readControllerFn().error).toBeUndefined();
	} finally {
		settleFn?.();
		await act(async () => root.unmount());
	}
});

it("rechecks resource eligibility after confirmation opens and preserves a failed deletion for retry", async () => {
	const failure = new ProjectRepositoryError({
		operation: "delete-resource",
		message: "Resource deletion rejected.",
	});
	const departedFn = vi.fn(async () => undefined);
	lower.deleteFx.mockReturnValueOnce(Effect.fail(failure)).mockImplementation((props) =>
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

class FailureBoundary extends Component<
	PropsWithChildren,
	{
		readonly failed: boolean;
	}
> {
	state = {
		failed: false,
	};
	static getDerivedStateFromError() {
		return {
			failed: true,
		};
	}
	render() {
		return this.state.failed ? null : this.props.children;
	}
}

it.each([
	Cause.die(new Error("Deletion defect")),
	Cause.interrupt(),
	Cause.combine(
		Cause.fail(
			new ProjectRepositoryError({
				operation: "delete-resource",
				message: "Rejected",
			}),
		),
		Cause.die(new Error("Publication defect")),
	),
])(
	"preserves the complete nonrecoverable deletion Cause at its mounted boundary: %s",
	async (cause) => {
		lower.deleteFx.mockReturnValue(Effect.failCause(cause));
		let controller: useEditorResourceDeleteController.Output | undefined;
		const Probe = () => {
			controller = useEditorResourceDeleteController({
				projectId: "exact.project",
				expectedRevision: 7,
				resourceUid: "image",
				canDelete: true,
				onDeletedFn: async () => undefined,
			});
			return null;
		};
		const caughtFn = vi.fn();
		const root = createRoot(document.createElement("div"), {
			onCaughtError: caughtFn,
		});
		try {
			await act(() =>
				root.render(
					<FailureBoundary>
						<Probe />
					</FailureBoundary>,
				),
			);
			await act(() => controller?.openFn());
			await act(() => controller?.confirmFn());
			expect(caughtFn).toHaveBeenCalledOnce();
			expect(caughtFn.mock.calls[0]?.[0]).toEqual(cause);
		} finally {
			await act(() => root.unmount());
		}
	},
);

it("settles an accepted deletion after retirement and reports its unexpected Cause", async () => {
	let settleFn: (() => void) | undefined;
	const accepted = new Promise<void>((resolveFn) => {
		settleFn = resolveFn;
	});
	const cause = Cause.combine(
		Cause.fail(
			new ProjectRepositoryError({
				operation: "delete-resource",
				message: "Rejected",
			}),
		),
		Cause.die(new Error("Retired publication defect")),
	);
	const settledFn = vi.fn();
	const departedFn = vi.fn(async () => undefined);
	lower.deleteFx.mockReturnValue(
		Effect.promise(() => accepted).pipe(
			Effect.andThen(Effect.sync(settledFn)),
			Effect.andThen(Effect.failCause(cause)),
			Effect.uninterruptible,
		),
	);
	let controller: useEditorResourceDeleteController.Output | undefined;
	const Probe = () => {
		controller = useEditorResourceDeleteController({
			projectId: "exact.project",
			expectedRevision: 7,
			resourceUid: "image",
			canDelete: true,
			onDeletedFn: departedFn,
		});
		return null;
	};
	const diagnostic = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const root = createRoot(document.createElement("div"));
	let deletion: Promise<void> | undefined;
	try {
		await act(() => root.render(<Probe />));
		await act(() => controller?.openFn());
		await act(() => {
			deletion = controller?.confirmFn();
		});
		await act(() => root.unmount());
		settleFn?.();
		await deletion;
		expect(settledFn).toHaveBeenCalledOnce();
		expect(departedFn).not.toHaveBeenCalled();
		expect(diagnostic).toHaveBeenCalledExactlyOnceWith(
			"Retired resource deletion failed.",
			cause,
		);
	} finally {
		settleFn?.();
		await deletion;
		await act(() => root.unmount());
		diagnostic.mockRestore();
	}
});
