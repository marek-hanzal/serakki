import { createFixtureFn } from "../ItemListView.shortcuts.test/fixture";
import { useParams, useSearch } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorProjectReplacementEpochAtom } from "~/authoring-session/atom/EditorProjectReplacementEpochAtom";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { readSectionIdFn } from "~/item-authoring/fn/readSectionIdFn";
import { Form } from "~/item-authoring/ui/Form";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { projectCommitFn } from "~/project-authoring/fn/projectCommitFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import type { TestEditorProjectTransport } from "~test/support/type/TestEditorProjectTransport";

export const mountItemSaveFn = async () => {
	let current: ReturnType<typeof useFormSession> | undefined;
	const Probe = () => {
		const session = useFormSession();
		current = session;
		return <session.form.Field name="title">{() => null}</session.form.Field>;
	};
	const FormView = () => {
		const { itemUid, sectionId } = useParams({
			strict: false,
		});
		const search = useSearch({
			strict: false,
		});
		if (itemUid === undefined) throw new Error("Missing routed Item.");
		return (
			<Form
				uid={itemUid}
				sectionId={readSectionIdFn(sectionId, "form")}
				create={search.create}
				defaultTitle={search.defaultTitle}
				resourceUid={search.resourceUid}
			>
				<Probe />
			</Form>
		);
	};
	const f = await createFixtureFn({
		initialPath:
			"/desktop/studio/view-a/editor/items/new-item/form/artwork?create=true&defaultTitle=Created&resourceUid=item-water",
		formViewFn: () => <FormView />,
	});
	const readProjectFn = (projectId = "view-a") => {
		const project = RendererAtomRegistry.get(EditorProjectAtom(projectId));
		if (project === undefined) throw new Error("Missing project.");
		return project;
	};
	const writeFn = vi.fn(async (request: TestEditorProjectTransport.UpsertItemRequest) => {
		const project = readProjectFn(request.projectId);
		const item = ItemSchema.parse(request.item);
		return {
			type: "success" as const,
			value: serializeProjectFn(
				projectCommitFn(
					{
						...project,
						title: project.config.meta.title,
						revision: project.revision + 1,
						config: {
							...project.config,
							itemById: new Map(project.config.itemById).set(item.uid, item),
						},
					},
					project.revision,
				),
			),
		};
	});
	const bridge: unknown = Reflect.get(globalThis, "serakki");
	if (typeof bridge !== "object" || bridge === null) throw new Error("Missing bridge.");
	const editor: unknown = Reflect.get(bridge, "editor");
	if (typeof editor !== "object" || editor === null) throw new Error("Missing editor.");
	Object.assign(editor, {
		upsertItemFn: writeFn,
	});
	const board = RendererRuntime.runSync(EditorBoardGameResource);
	const gate = Promise.withResolvers<void>();
	const publishingFn = vi.fn(() => Effect.promise(() => gate.promise));
	vi.spyOn(board, "publishFx").mockImplementation(publishingFn);
	const readSessionFn = () => {
		if (current === undefined) throw new Error("Missing mounted Item form.");
		return current;
	};
	let saving: Promise<boolean> | undefined;
	return {
		...f,
		writeFn,
		publishingFn,
		readSessionFn,
		readProjectFn,
		saveFn: async () => {
			await act(async () => {
				saving = readSessionFn().saveFn();
			});
		},
		settleFn: async () => {
			await act(async () => {
				gate.resolve();
				await saving;
			});
		},
		replaceFn: async () =>
			act(async () => {
				const epoch = EditorProjectReplacementEpochAtom("view-a");
				RendererAtomRegistry.set(epoch, RendererAtomRegistry.get(epoch) + 1);
				RendererAtomRegistry.set(EditorProjectAtom("view-a"), {
					replacement: readProjectFn(),
				});
			}),
		closeFn: async () => {
			gate.resolve();
			await act(async () => {
				await saving;
			});
			await f.closeFn();
		},
	};
};
