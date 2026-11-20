import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { createFixtureFn } from "~test/item-authoring/support/itemRouterFixture";
import { StudioFormSectionPage } from "~studio/studio-control/ui/StudioFormSectionPage";
// @vitest-environment jsdom
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { useParams } from "@tanstack/react-router";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useFormController } from "~studio/item-authoring/ui/useFormController";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readProjectDescriptorFn } from "~studio/project-authoring/fn/readProjectDescriptorFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import type { TestStudioProjectTransport } from "~test/support/type/TestStudioProjectTransport";

let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
let current: useFormController.Output | undefined;
const readFn = () => {
	if (!current) throw Error("Missing Item form");
	return current;
};
const readProjectFn = () => {
	const p = RendererAtomRegistry.get(StudioProjectAtom("view-a"));
	if (!p) throw Error("Missing project");
	return p;
};
let holdValidationFn: ((gate: Promise<void>, startedFn: () => void) => void) | undefined;
const Probe = () => {
	const p = useStudioProject();
	const { itemUid } = useParams({
		strict: false,
	});
	const item = p.config.itemById.get(IdKeySchema.parse(itemUid));
	if (!item) throw Error("Missing Item");
	const controller = useFormController({
		initialItem: item,
		isNew: false,
		onInvalidSectionFn: () => undefined,
	});
	current = controller;
	return (
		<StudioFormSectionPage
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
		</StudioFormSectionPage>
	);
};
const mountFn = async () => {
	fixture = await createFixtureFn({
		initialPath: `/studio/view-a/items/${U.water}/form/identity`,
		formViewFn: () => <Probe />,
	});
	const f = fixture;
	await act(async () => {
		const p = readProjectFn();
		RendererAtomRegistry.set(StudioProjectAtom("view-a"), {
			replacement: {
				...p,
				title: p.config.meta.title,
			},
		});
	});
	const writeFn = vi.fn(async (request: TestStudioProjectTransport.UpsertItemRequest) => {
		const p = readProjectFn();
		if (request.expectedRevision === undefined) throw Error("Missing expected revision");
		const item = ItemSchema.parse(request.item);
		return {
			type: "success",
			value: serializeProjectFn({
				...readProjectDescriptorFn(p),
				resources: p.resources,
				config: {
					...p.config,
					itemById: new Map(p.config.itemById).set(item.uid, item),
				},
				previousRevision: request.expectedRevision,
				revision: request.expectedRevision + 1,
			}),
		};
	});
	const bridge: unknown = Reflect.get(globalThis, "serakkiStudio");
	if (typeof bridge !== "object" || bridge === null) throw Error("Missing bridge");
	const studio: unknown = Reflect.get(bridge, "studio");
	if (typeof studio !== "object" || studio === null) throw Error("Missing studio");
	Object.assign(studio, {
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
		unsaved: RendererRuntime.runSync(StudioUnsavedChanges),
	};
};
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	current = undefined;
	holdValidationFn = undefined;
	vi.restoreAllMocks();
});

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

it("keeps the Exit-owned Save admitted while ordinary form actions are locked", async () => {
	const f = await mountFn();
	await act(async () => {
		f.exitFn();
	});
	expect(f.unsaved.getSnapshotFn().promptOpen).toBe(true);
	await act(async () => f.unsaved.decideFn("save"));
	await act(async () => vi.waitFor(() => expect(f.isPendingFn()).toBe(false)));
	expect(f.writeFn).toHaveBeenCalledOnce();
	expect(readProjectFn().config.itemById.get(U.water)?.title).toBe("Local draft");
	expect(f.leaveFn).toHaveBeenCalledOnce();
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
		expect(readProjectFn().config.itemById.get(U.water)?.title).toBe("Local draft");
		expect(readFn().isDirty).toBe(false);
		await act(async () => f.unsaved.decideFn("cancel"));
		expect(f.unsaved.getSnapshotFn().hasDirtySession).toBe(false);
	} finally {
		gate.resolve();
		await saving;
		await act(async () => f.unsaved.decideFn("cancel"));
	}
});
