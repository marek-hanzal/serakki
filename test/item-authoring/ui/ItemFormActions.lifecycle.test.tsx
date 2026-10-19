import { createFixtureFn } from "./ItemListView.shortcuts.test/fixture";
import { EditorFormSectionPage } from "~/editor-control/ui/EditorFormSectionPage";
// @vitest-environment jsdom
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { useParams } from "@tanstack/react-router";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useFormController } from "~/item-authoring/ui/useFormController";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readProjectDescriptorFn } from "~/project-authoring/fn/readProjectDescriptorFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import type { TestEditorProjectTransport } from "~test/support/type/TestEditorProjectTransport";

let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
let current: useFormController.Output | undefined;
const readFn = () => {
	if (!current) throw Error("Missing Item form");
	return current;
};
const readProjectFn = () => {
	const p = RendererAtomRegistry.get(EditorProjectAtom("view-a"));
	if (!p) throw Error("Missing project");
	return p;
};
let holdValidationFn: ((gate: Promise<void>, startedFn: () => void) => void) | undefined;
const Probe = () => {
	const p = useEditorProject();
	const { itemUid } = useParams({
		strict: false,
	});
	const item = p.config.itemById.get(itemUid ?? "");
	if (!item) throw Error("Missing Item");
	const controller = useFormController({
		initialItem: item,
		isNew: false,
		onInvalidSectionFn: () => undefined,
	});
	current = controller;
	return (
		<EditorFormSectionPage
			discardFn={async () => controller.discardFn()}
			saveFn={controller.saveFn}
			saveEnabled={controller.isDirty}
			saving={controller.isSaving}
			error={controller.error}
		>
			<button
				data-action="mutate draft"
				onClick={() => controller.form.setFieldValue("title", "Late field change")}
			>
				Mutate draft
			</button>
			<controller.form.Field name="title">
				{(field) => {
					holdValidationFn = (gate, startedFn) => {
						const validateFn = field.form.validateAllFields;
						vi.spyOn(field.form, "validateAllFields").mockImplementation(
							async (cause) => {
								startedFn();
								await gate;
								return validateFn(cause);
							},
						);
					};
					return null;
				}}
			</controller.form.Field>
		</EditorFormSectionPage>
	);
};
const mountFn = async () => {
	fixture = await createFixtureFn({
		initialPath: "/desktop/studio/view-a/editor/items/water/form/identity",
		formViewFn: () => <Probe />,
	});
	const f = fixture;
	await act(async () => {
		const p = readProjectFn();
		RendererAtomRegistry.set(EditorProjectAtom("view-a"), {
			replacement: {
				...p,
				title: p.config.meta.title,
			},
		});
	});
	const writeFn = vi.fn(async (request: TestEditorProjectTransport.UpsertItemRequest) => {
		const p = readProjectFn();
		if (request.expectedRevision === undefined) throw Error("Missing expected revision");
		const item = ItemSchema.parse(request.item);
		return {
			type: "success",
			value: serializeProjectFn({
				...readProjectDescriptorFn(p),
				config: {
					...p.config,
					itemById: new Map(p.config.itemById).set(item.uid, item),
				},
				previousRevision: request.expectedRevision,
				revision: request.expectedRevision + 1,
			}),
		};
	});
	const bridge: unknown = Reflect.get(globalThis, "serakki");
	if (typeof bridge !== "object" || bridge === null) throw Error("Missing bridge");
	const editor: unknown = Reflect.get(bridge, "editor");
	if (typeof editor !== "object" || editor === null) throw Error("Missing editor");
	Object.assign(editor, {
		upsertItemFn: writeFn,
	});
	f.refreshProjectFn.mockImplementation(async () => ({
		type: "success",
		value: serializeProjectFn(readProjectFn()),
	}));
	await act(async () => readFn().form.setFieldValue("title", "Local draft"));
	return {
		...f,
		writeFn,
		unsaved: RendererRuntime.runSync(EditorUnsavedChanges),
	};
};
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	current = undefined;
	holdValidationFn = undefined;
	vi.restoreAllMocks();
});

it.each([
	"Exit",
])(
	"rejects a retained user Save during %s, keeps its draft, and admits a fresh retry",
	async (command) => {
		const f = await mountFn();
		const old = readFn().saveFn;
		await act(async () => {
			if (command === "Exit") f.exitFn();
			else f.refreshFn();
			expect(await old()).toBe(false);
		});
		expect(f.unsaved.getSnapshotFn().promptOpen).toBe(true);
		expect(f.writeFn).not.toHaveBeenCalled();
		expect(readFn().form.state.values.title).toBe("Local draft");
		await act(async () => f.unsaved.decideFn("cancel"));
		await act(async () => expect(await old()).toBe(false));
		await act(async () => expect(await readFn().saveFn()).toBe(true));
		expect(f.writeFn).toHaveBeenCalledOnce();
		expect(readProjectFn().config.itemById.get("water")?.title).toBe("Local draft");
	},
);

it("does not admit a user Save whose awaited validation finishes inside an Exit decision", async () => {
	const f = await mountFn();
	const gate = Promise.withResolvers<void>();
	const started = vi.fn();
	holdValidationFn?.(gate.promise, started);
	let saving: Promise<boolean> | undefined;
	try {
		await act(async () => {
			saving = readFn().saveFn();
		});
		await vi.waitFor(() => expect(started).toHaveBeenCalled());
		await act(async () => f.exitFn());
		await act(async () => {
			gate.resolve();
			expect(await saving).toBe(false);
		});
		expect(f.writeFn).not.toHaveBeenCalled();
		expect(readFn().form.state.values.title).toBe("Local draft");
	} finally {
		gate.resolve();
		await saving;
		await act(async () => f.unsaved.decideFn("cancel"));
	}
});

it.each([
	"Exit",
])("keeps the %s-owned Save admitted while ordinary form actions are locked", async (command) => {
	const f = await mountFn();
	await act(async () => {
		if (command === "Exit") f.exitFn();
		else f.refreshFn();
	});
	expect(f.unsaved.getSnapshotFn().promptOpen).toBe(true);
	await act(async () => f.unsaved.decideFn("save"));
	await act(async () => vi.waitFor(() => expect(f.isPendingFn()).toBe(false)));
	expect(f.writeFn).toHaveBeenCalledOnce();
	expect(readProjectFn().config.itemById.get("water")?.title).toBe("Local draft");
	if (command === "Exit") expect(f.leaveFn).toHaveBeenCalledOnce();
	else expect(f.refreshProjectFn).toHaveBeenCalledOnce();
});

it("rejects old user Save throughout hard Refresh and does not borrow the refreshed draft", async () => {
	const f = await mountFn();
	const old = readFn().saveFn;
	const gate = Promise.withResolvers<void>();
	f.awaitIdleFn.mockImplementation(async () => {
		await gate.promise;
		return {
			type: "success",
			value: undefined,
		};
	});
	try {
		await act(async () => {
			f.refreshFn();
			expect(await old()).toBe(false);
		});
		await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
		expect(f.writeFn).not.toHaveBeenCalled();
		expect(readFn().form.state.values.title).toBe("Local draft");
	} finally {
		await act(async () => gate.resolve());
	}
	await act(async () => vi.waitFor(() => expect(f.isPendingFn()).toBe(false)));
	expect(readFn().form.state.values.title).not.toBe("Local draft");
	await act(async () => readFn().form.setFieldValue("title", "Refreshed draft"));
	await act(async () => expect(await old()).toBe(false));
	expect(f.writeFn).not.toHaveBeenCalled();
	await act(async () => expect(await readFn().saveFn()).toBe(true));
	expect(f.writeFn).toHaveBeenCalledOnce();
});

it("locks form Discard and owned field events synchronously when Exit starts", async () => {
	const f = await mountFn();
	const discard = f.host.querySelector<HTMLButtonElement>('[data-action="discard changes"]');
	const field = f.host.querySelector<HTMLButtonElement>('[data-action="mutate draft"]');
	if (!discard || !field) throw Error("Missing real form controls");
	await act(async () => {
		f.exitFn();
		discard.click();
		field.click();
	});
	expect(readFn().form.state.values.title).toBe("Local draft");
	expect(f.writeFn).not.toHaveBeenCalled();
	await act(async () => f.unsaved.decideFn("cancel"));
});

it("settles an accepted Item Save as pristine when Exit starts before its native commit returns", async () => {
	const f = await mountFn();
	const nativeFn = f.writeFn.getMockImplementation();
	if (!nativeFn) throw Error("Missing write");
	const gate = Promise.withResolvers<void>();
	f.writeFn.mockImplementationOnce(async (request) => {
		await gate.promise;
		return nativeFn(request);
	});
	let saving: Promise<boolean> | undefined;
	try {
		await act(async () => {
			saving = readFn().saveFn();
		});
		await vi.waitFor(() => expect(f.writeFn).toHaveBeenCalledOnce());
		await act(async () => f.exitFn());
		await act(async () => {
			gate.resolve();
			await saving;
		});
		expect(readProjectFn().config.itemById.get("water")?.title).toBe("Local draft");
		expect(readFn().isDirty).toBe(false);
		await act(async () => f.unsaved.decideFn("cancel"));
		expect(f.unsaved.getSnapshotFn().hasDirtySession).toBe(false);
	} finally {
		gate.resolve();
		await saving;
		await act(async () => f.unsaved.decideFn("cancel"));
	}
});
