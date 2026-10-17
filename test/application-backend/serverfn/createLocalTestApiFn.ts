import { Effect } from "effect";
import type { LocalBackend } from "~/application-backend/service/ApplicationBackend";
import { installLocalBackendFx } from "~/application-backend/layer/LocalLayer";
import { handleBackendEventsFn } from "~/application-backend/server/handleBackendEventsFn";
import { handleMcpRequestFn } from "~/authoring-mcp/server/handleMcpRequestFn";
import { GameMediaHandler } from "~/resource-delivery/server/GameMediaHandler";
import { EditorMediaHandler } from "~/resource-delivery/server/EditorMediaHandler";
import { fetchServerFunctionTestFn, invokeServerFunctionTestFn } from "./mockStartServerFunctions";
import * as Client from "~/application-backend/serverfn/ClientServerFns";
import * as Project from "~/project-authoring/serverfn/ProjectDataServerFns";
import * as NativeProject from "~/project-authoring/serverfn/ProjectServerFns";
import {
	ResourceImportHandler,
	ResourceReplaceHandler,
} from "~/resource-authoring/server/ResourceUploadHandlers";
import * as Game from "~/game-catalog/serverfn/GameServerFns";
import * as Save from "~/game-persistence/serverfn/SaveServerFns";
import * as Preference from "~/application-backend/serverfn/PreferenceServerFns";
import * as Diagnostics from "~/application-backend/serverfn/DiagnosticsServerFns";
import * as Mcp from "~/authoring-mcp/serverfn/EditorMcpServerFns";

// These addresses identify old scenario inputs only. Production RPC addresses come from Start.
const operations: Readonly<Record<string, unknown>> = {
	"/api/client/open": Client.clientOpenFn,
	"/api/client/close": Client.clientCloseFn,
	"/api/games/list": Game.gamesListFn,
	"/api/games/read": Game.gamesReadFn,
	"/api/games/register": Game.gamesRegisterFn,
	"/api/games/remove": Game.gamesRemoveFn,
	"/api/games/release": Game.gamesReleaseFn,
	"/api/games/install-build": Game.gamesInstallBuildFn,
	"/api/projects/status": Project.projectStatusFn,
	"/api/projects/idle": Project.projectIdleFn,
	"/api/projects/list": Project.projectListFn,
	"/api/projects/read": Project.projectReadFn,
	"/api/projects/persistence-status": Project.projectPersistenceStatusFn,
	"/api/projects/create": Project.projectCreateFn,
	"/api/projects/delete": Project.projectDeleteFn,
	"/api/projects/refresh": Project.projectRefreshFn,
	"/api/projects/config": Project.projectConfigFn,
	"/api/projects/items/upsert": Project.projectItemsUpsertFn,
	"/api/projects/items/delete": Project.projectItemsDeleteFn,
	"/api/projects/resources/metadata": Project.projectResourcesMetadataFn,
	"/api/projects/resources/delete": Project.projectResourcesDeleteFn,
	"/api/projects/resources/replace": Project.projectResourcesReplaceFn,
	"/api/projects/notes/list": Project.projectNotesListFn,
	"/api/projects/notes/create": Project.projectNotesCreateFn,
	"/api/projects/notes/delete": Project.projectNotesDeleteFn,
	"/api/projects/notes/update": Project.projectNotesUpdateFn,
	"/api/projects/dismiss": NativeProject.projectDismissFn,
	"/api/projects/build": NativeProject.projectBuildFn,
	"/api/projects/build/version": NativeProject.projectBuildVersionFn,
	"/api/projects/resources/optimize": NativeProject.projectResourcesOptimizeFn,
	"/api/editor-mcp/overview": Mcp.editorMcpOverviewFn,
	"/api/editor-mcp/configure": Mcp.editorMcpConfigureFn,
	"/api/editor-mcp/command": Mcp.editorMcpCommandFn,
	"/api/editor-mcp/context/set": Mcp.editorMcpContextSetFn,
	"/api/editor-mcp/context/clear": Mcp.editorMcpContextClearFn,
	"/api/editor-mcp/result": Mcp.editorMcpResultFn,
	"/api/preferences/accent/read": Preference.preferencesAccentReadFn,
	"/api/preferences/accent/write": Preference.preferencesAccentWriteFn,
	"/api/preferences/cheats/read": Preference.preferencesCheatsReadFn,
	"/api/preferences/cheats/write": Preference.preferencesCheatsWriteFn,
	"/api/preferences/sound/read": Preference.preferencesSoundReadFn,
	"/api/preferences/sound/write": Preference.preferencesSoundWriteFn,
	"/api/preferences/last-played/read": Preference.preferencesLastPlayedReadFn,
	"/api/preferences/last-played/write": Preference.preferencesLastPlayedWriteFn,
	"/api/diagnostics/batch": Diagnostics.diagnosticsBatchFn,
};

/** One native host fixture; actual declared server functions own validation and admission. */
export const createLocalTestApiFn = (local: LocalBackend) => {
	const fetchFn = async (request: Request): Promise<Response> => {
		Effect.runSync(installLocalBackendFx(local));
		try {
			if (request.headers.has("x-serakki-test-function"))
				return await fetchServerFunctionTestFn(request);
			const url = new URL(request.url);
			if (url.pathname === "/api/events") return handleBackendEventsFn(request);
			if (url.pathname === "/api/media/game") return GameMediaHandler(request);
			if (url.pathname === "/api/media/editor") return EditorMediaHandler(request);
			if (
				[
					"/api/mcp",
					"/api/mcp/status",
					"/api/artworks/atlas",
				].includes(url.pathname) ||
				url.pathname.startsWith("/.well-known/") ||
				url.pathname.startsWith("/api/oauth/") ||
				url.pathname.startsWith("/api/artworks/") ||
				url.pathname.startsWith("/api/board/screenshots/")
			)
				return await handleMcpRequestFn(request);
			if (url.pathname.startsWith("/api/saves/")) {
				const packageId = url.searchParams.has("packageId")
					? JSON.parse(url.searchParams.get("packageId") ?? "null")
					: undefined;
				const slot = url.searchParams.get("slot") ?? undefined;
				if (url.pathname === "/api/saves/read") {
					const result = await invokeServerFunctionTestFn(Save.savesReadFn, request, {
						packageId,
						slot,
					});
					if (!result.ok) return result;
					const value: unknown = await result.json();
					return value === null
						? new Response(null, {
								status: 204,
							})
						: new Response(Uint8Array.from(Object.values(value ?? {})), {
								headers: {
									"Content-Type": "application/octet-stream",
								},
							});
				}
				if (
					[
						"/api/saves/write",
						"/api/saves/restore",
					].includes(url.pathname)
				)
					return invokeServerFunctionTestFn(
						url.pathname.endsWith("/write") ? Save.savesWriteFn : Save.savesRestoreFn,
						request,
						{
							packageId,
							...(url.pathname.endsWith("/write")
								? {
										slot,
									}
								: {}),
							bytes: new Uint8Array(await request.arrayBuffer()),
						},
					);
				return invokeServerFunctionTestFn(
					url.pathname.endsWith("/list") ? Save.savesListFn : Save.savesClearFn,
					request,
					await request.json(),
				);
			}
			if (url.pathname === "/api/editor/resources/import")
				return ResourceImportHandler({
					local,
					request,
				});
			if (url.pathname === "/api/editor/resources/replace")
				return ResourceReplaceHandler({
					local,
					request,
				});
			const operation = operations[url.pathname];
			if (operation === undefined)
				return new Response(null, {
					status: 404,
				});
			const text = request.body === null ? "" : await request.text();
			return invokeServerFunctionTestFn(
				operation,
				request,
				text === "" ? undefined : JSON.parse(text),
			);
		} finally {
			/* The fixture process owns its installed backend across delayed body reads. */
		}
	};
	return {
		fetch: fetchFn,
		request: (input: string | Request, init?: RequestInit) =>
			fetchFn(
				input instanceof Request
					? input
					: new Request(new URL(input, "http://localhost"), init),
			),
		backend: local,
	};
};
