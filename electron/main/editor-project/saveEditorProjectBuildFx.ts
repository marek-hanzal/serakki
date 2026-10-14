import * as NodeServices from "@effect/platform-node/NodeServices";
import { dialog, type BrowserWindow } from "electron";
import { Effect } from "effect";

import type { EditorProjectTransport } from "~/project-authoring/type/EditorProjectTransport";
import type { OwnedEditorProjectRepository } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { createEditorJsonExportDirectoryFx } from "./createEditorJsonExportDirectoryFx";
import type { NativeClientAdmission } from "~electron/main/security/NativeClientAdmission";

/** Exports the selected exact build as another directly openable game directory. */
export const saveEditorProjectBuildFx = Effect.fn("saveEditorProjectBuildFx")(
	({
		client,
		repository,
		request,
		window,
	}: {
		readonly client: NativeClientAdmission;
		readonly repository: OwnedEditorProjectRepository;
		readonly request: EditorProjectTransport.ReadBuildRequest;
		readonly window: BrowserWindow;
	}) =>
		Effect.gen(function* () {
			const selection = yield* Effect.tryPromise({
				try: () =>
					dialog.showOpenDialog(window, {
						title: "Export game directory",
						buttonLabel: "Export here",
						properties: [
							"openDirectory",
							"createDirectory",
						],
					}),
				catch: (cause) => cause,
			});
			const parent = selection.filePaths[0];
			if (selection.canceled || parent === undefined) return false;
			yield* client.withActiveFx(
				repository.withProjectBuildPathFx(request, (source) =>
					createEditorJsonExportDirectoryFx({
						source,
						parent,
						directoryName: encodeGameProjectFileStemFn(request.projectId),
					}).pipe(Effect.provide(NodeServices.layer)),
				),
			);
			return true;
		}).pipe(
			Effect.provide(NodeServices.layer),
			Effect.mapError((cause) =>
				cause instanceof ProjectRepositoryError
					? cause
					: new ProjectRepositoryError({
							operation: "save-project-build",
							message:
								cause instanceof Error
									? cause.message
									: "The game directory could not be exported.",
							cause,
						}),
			),
		),
);
