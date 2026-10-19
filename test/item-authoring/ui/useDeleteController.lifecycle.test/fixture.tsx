import { createFixtureFn } from "../ItemListView.shortcuts.test/fixture";
import { useParams } from "@tanstack/react-router";
import { act } from "react";
import { vi } from "vitest";
import { useDeleteController } from "~/item-authoring/ui/useDeleteController";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { forceDeleteFx } from "~/item-authoring/fx/forceDeleteFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { readProjectDescriptorFn } from "~/project-authoring/fn/readProjectDescriptorFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import type { EditorProjectTransport } from "~/project-authoring/type/EditorProjectTransport";
import type { TestEditorProjectTransport } from "~test/support/type/TestEditorProjectTransport";

let current: useDeleteController.Output | undefined;
export const readFn = () => {
	if (!current) throw Error("Missing Item delete controller.");
	return current;
};
export const pathFn = (id = "view-a", uid = "water", section = "delete") =>
	`/desktop/studio/${id}/editor/items/${uid}/detail/${section}`;
export const projectFn = (id = "view-a") => {
	const p = RendererAtomRegistry.get(EditorProjectAtom(id));
	if (!p) throw Error("Missing project.");
	return p;
};
const Probe = () => {
	const { itemUid } = useParams({
		strict: false,
	});
	const project = useEditorProject();
	const item = project.config.itemById.get(itemUid ?? "");
	if (!item) return null;
	return <Controller item={item} />;
};
const Controller = ({ item }: useDeleteController.Props) => {
	current = useDeleteController({
		item,
	});
	return null;
};
export const mountFn = async ({
	blocked = false,
	projectLoaderFn,
	onErrorFn,
}: {
	readonly blocked?: boolean;
	readonly projectLoaderFn?: (id: string) => Promise<void> | undefined;
	readonly onErrorFn?: (error: unknown) => void;
} = {}) => {
	const f = await createFixtureFn({
		initialPath: pathFn(),
		detailViewFn: () => <Probe />,
		projectLoaderFn,
		onErrorFn,
	});
	await act(async () => {
		for (const id of [
			"view-a",
			"view-b",
		]) {
			const p = projectFn(id);
			const config = serializeGameConfigFn(p.config);
			const water = config.items.water;
			if (!water) throw Error("Missing fixture Item.");
			RendererAtomRegistry.set(EditorProjectAtom(id), {
				replacement: {
					...p,
					title: config.meta.title,
					config: prepareGameConfigFn({
						...config,
						items: {
							water,
							stone: {
								...water,
								uid: "stone",
								title: "Stone",
							},
						},
						templates: blocked
							? [
									{
										uid: "seed",
										title: "Seed",
										width: 1,
										height: 1,
										board: [
											{
												x: 0,
												y: 0,
												itemUid: "water",
											},
										],
									},
								]
							: [],
						start: {
							...config.start,
							spaces: blocked
								? [
										{
											space: 0,
											templateUid: "seed",
										},
									]
								: [],
						},
					}),
				},
			});
		}
	});
	f.refreshProjectFn.mockImplementation(async () => {
		const p = projectFn();
		return {
			type: "success",
			value: serializeProjectFn({
				...readProjectDescriptorFn(p),
				revision: p.revision,
				config: p.config,
				resources: p.resources,
			}),
		};
	});
	const deleteItemFn = vi.fn(
		async (
			request: ProjectRepository.DeleteItemProps,
		): Promise<EditorProjectTransport.Result<TestEditorProjectTransport.Commit>> => {
			const p = projectFn(request.projectId);
			const { config } = RendererRuntime.runSync(
				forceDeleteFx({
					config: p.config,
					itemUid: request.itemUid,
				}),
			);
			return {
				type: "success",
				value: serializeProjectFn({
					...readProjectDescriptorFn(p),
					config,
					revision: request.expectedRevision + 1,
					previousRevision: request.expectedRevision,
				}),
			};
		},
	);
	const bridge: unknown = Reflect.get(globalThis, "serakki");
	if (typeof bridge !== "object" || bridge === null) throw Error("Missing bridge.");
	const editor: unknown = Reflect.get(bridge, "editor");
	if (typeof editor !== "object" || editor === null) throw Error("Missing editor.");
	Object.assign(editor, {
		deleteItemFn,
	});
	return {
		...f,
		deleteItemFn,
		closeFn: async () => {
			await f.closeFn();
			current = undefined;
		},
	};
};
