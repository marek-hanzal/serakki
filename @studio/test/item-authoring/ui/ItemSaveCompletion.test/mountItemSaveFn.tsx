import { createFixtureFn } from "~test/item-authoring/support/itemRouterFixture";
import { useParams, useSearch } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { vi } from "vitest";
import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioProjectReplacementEpochAtom } from "~studio/authoring-session/atom/StudioProjectReplacementEpochAtom";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { readSectionIdFn } from "~studio/item-authoring/fn/readSectionIdFn";
import { Form } from "~studio/item-authoring/ui/Form";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { projectCommitFn } from "~studio/project-authoring/fn/projectCommitFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { StudioTestUids } from "~test/project-authoring/support/studioTestPayload";

export const mountItemSaveFn = async () => {
	const itemUid = 0xf0000001;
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
				uid={IdKeySchema.parse(itemUid)}
				sectionId={readSectionIdFn(sectionId, "form")}
				seed={{
					create: search.create,
					defaultTitle: search.defaultTitle,
					resourceUid: IdSchema.safeParse(search.resourceUid).data,
				}}
				selection={{}}
			>
				<Probe />
			</Form>
		);
	};
	const f = await createFixtureFn({
		initialPath: `/studio/view-a/items/${itemUid}/form/artwork?create=true&defaultTitle=Created&resourceUid=${StudioTestUids.waterArtwork}`,
		formViewFn: () => <FormView />,
	});
	const readProjectFn = (projectId = "view-a") => {
		const project = RendererAtomRegistry.get(StudioProjectAtom(projectId));
		if (project === undefined) throw new Error("Missing project.");
		return project;
	};
	const writeFn = vi.fn(async (request: ProjectRepository.UpsertItemProps) => {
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
	const bridge: unknown = Reflect.get(globalThis, "serakkiStudio");
	if (typeof bridge !== "object" || bridge === null) throw new Error("Missing bridge.");
	const studio: unknown = Reflect.get(bridge, "studio");
	if (typeof studio !== "object" || studio === null) throw new Error("Missing Studio.");
	Object.assign(studio, {
		upsertItemFn: writeFn,
	});
	const board = RendererRuntime.runSync(StudioBoardGameResource);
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
		itemUid,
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
				const epoch = StudioProjectReplacementEpochAtom("view-a");
				RendererAtomRegistry.set(epoch, RendererAtomRegistry.get(epoch) + 1);
				RendererAtomRegistry.set(StudioProjectAtom("view-a"), {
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
