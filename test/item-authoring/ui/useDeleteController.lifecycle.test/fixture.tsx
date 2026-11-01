import { createFixtureFn } from "../ItemListView.shortcuts.test/fixture";
import { useParams } from "@tanstack/react-router";
import { act } from "react";
import { vi } from "vitest";
import { useDeleteController } from "~/item-authoring/ui/useDeleteController";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { forceDeleteFx } from "~/item-authoring/fx/forceDeleteFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { readProjectDescriptorFn } from "~/project-authoring/fn/readProjectDescriptorFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import type { StudioProjectTransport } from "~/project-authoring/type/StudioProjectTransport";
import type { TestStudioProjectTransport } from "~test/support/type/TestStudioProjectTransport";

let current: useDeleteController.Output | undefined;
export const readFn = () => {
	if (!current) throw Error("Missing Item delete controller.");
	return current;
};
export const pathFn = (id = "view-a", uid = "water", section = "delete") =>
	`/desktop/studio/${id}/items/${uid}/detail/${section}`;
export const projectFn = (id = "view-a") => {
	const p = RendererAtomRegistry.get(StudioProjectAtom(id));
	if (!p) throw Error("Missing project.");
	return p;
};
const Probe = () => {
	const { itemUid } = useParams({
		strict: false,
	});
	const project = useStudioProject();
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
			RendererAtomRegistry.set(StudioProjectAtom(id), {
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
						spaces: blocked
							? [
									{
										ruleSets: [],
										conditions: [],
										lines: [],
										atmosphereUid: "atmosphere:default",
										mask: [],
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
							initialSpaceUids: blocked
								? [
										"seed",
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
		): Promise<StudioProjectTransport.Result<TestStudioProjectTransport.Commit>> => {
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
	const studio: unknown = Reflect.get(bridge, "studio");
	if (typeof studio !== "object" || studio === null) throw Error("Missing Studio.");
	Object.assign(studio, {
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
