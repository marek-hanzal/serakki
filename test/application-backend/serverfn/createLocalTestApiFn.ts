import {
	fetchServerFunctionTestFn,
	invokeServerFunctionTestFn,
} from "~test/application-backend/serverfn/mockStartServerFunctions";
import { studioMcpResultFn } from "~/authoring-mcp/serverfn/studioMcpResultFn";
import { studioMcpContextClearFn } from "~/authoring-mcp/serverfn/studioMcpContextClearFn";
import { studioMcpContextSetFn } from "~/authoring-mcp/serverfn/studioMcpContextSetFn";
import { studioMcpCommandFn } from "~/authoring-mcp/serverfn/studioMcpCommandFn";
import { studioMcpOverviewFn } from "~/authoring-mcp/serverfn/studioMcpOverviewFn";
import { clientOpenFn } from "~/application-backend/serverfn/clientOpenFn";
import { clientCloseFn } from "~/application-backend/serverfn/clientCloseFn";
import { gamesListFn } from "~/game-catalog/serverfn/gamesListFn";
import { gamesReadFn } from "~/game-catalog/serverfn/gamesReadFn";
import { gamesRegisterFn } from "~/game-catalog/serverfn/gamesRegisterFn";
import { gamesRemoveFn } from "~/game-catalog/serverfn/gamesRemoveFn";
import { gamesReleaseFn } from "~/game-catalog/serverfn/gamesReleaseFn";
import { gamesInstallBuildFn } from "~/game-catalog/serverfn/gamesInstallBuildFn";
import { savesReadFn } from "~/game-persistence/serverfn/savesReadFn";
import { savesWriteFn } from "~/game-persistence/serverfn/savesWriteFn";
import { savesRestoreFn } from "~/game-persistence/serverfn/savesRestoreFn";
import { savesListFn } from "~/game-persistence/serverfn/savesListFn";
import { savesClearFn } from "~/game-persistence/serverfn/savesClearFn";
import { preferencesAccentReadFn } from "~/application-backend/serverfn/preferencesAccentReadFn";
import { preferencesAccentWriteFn } from "~/application-backend/serverfn/preferencesAccentWriteFn";
import { preferencesCheatsReadFn } from "~/application-backend/serverfn/preferencesCheatsReadFn";
import { preferencesCheatsWriteFn } from "~/application-backend/serverfn/preferencesCheatsWriteFn";
import { preferencesSoundReadFn } from "~/application-backend/serverfn/preferencesSoundReadFn";
import { preferencesSoundWriteFn } from "~/application-backend/serverfn/preferencesSoundWriteFn";
import { preferencesLastPlayedReadFn } from "~/application-backend/serverfn/preferencesLastPlayedReadFn";
import { preferencesLastPlayedWriteFn } from "~/application-backend/serverfn/preferencesLastPlayedWriteFn";
import { diagnosticsBatchFn } from "~/application-backend/serverfn/diagnosticsBatchFn";
import { Effect } from "effect";
import { type LocalBackend } from "~/application-backend/service/LocalBackend";
import { installLocalBackendFx } from "~/application-backend/fx/installLocalBackendFx";
import { handleBackendEventsFn } from "~/application-backend/handler/handleBackendEventsFn";
import { handleMcpRequestFn } from "~/authoring-mcp/handler/handleMcpRequestFn";
import { handleGameMediaFn } from "~/resource-delivery/handler/handleGameMediaFn";
import { handleStudioMediaFn } from "~/resource-delivery/handler/handleStudioMediaFn";
import { handleResourceImportFn } from "~/resource-authoring/handler/handleResourceImportFn";
import { handleResourceReplaceFn } from "~/resource-authoring/handler/handleResourceReplaceFn";

import { projectStatusFn } from "~/project-authoring/serverfn/projectStatusFn";
import { projectIdleFn } from "~/project-authoring/serverfn/projectIdleFn";
import { projectListFn } from "~/project-authoring/serverfn/projectListFn";
import { projectReadFn } from "~/project-authoring/serverfn/projectReadFn";
import { projectPersistenceStatusFn } from "~/project-authoring/serverfn/projectPersistenceStatusFn";
import { projectCreateFn } from "~/project-authoring/serverfn/projectCreateFn";
import { projectDeleteFn } from "~/project-authoring/serverfn/projectDeleteFn";
import { projectRefreshFn } from "~/project-authoring/serverfn/projectRefreshFn";
import { projectConfigFn } from "~/project-authoring/serverfn/projectConfigFn";
import { projectItemsUpsertFn } from "~/project-authoring/serverfn/projectItemsUpsertFn";
import { projectItemsDeleteFn } from "~/project-authoring/serverfn/projectItemsDeleteFn";
import { projectResourcesMetadataFn } from "~/project-authoring/serverfn/projectResourcesMetadataFn";
import { projectResourcesDeleteFn } from "~/project-authoring/serverfn/projectResourcesDeleteFn";
import { projectResourcesReplaceFn } from "~/project-authoring/serverfn/projectResourcesReplaceFn";
import { projectResourcesOptimizeFn } from "~/project-authoring/serverfn/projectResourcesOptimizeFn";
import { projectNotesListFn } from "~/project-authoring/serverfn/projectNotesListFn";
import { projectNotesCreateFn } from "~/project-authoring/serverfn/projectNotesCreateFn";
import { projectNotesDeleteFn } from "~/project-authoring/serverfn/projectNotesDeleteFn";
import { projectNotesUpdateFn } from "~/project-authoring/serverfn/projectNotesUpdateFn";
import { projectDismissFn } from "~/project-authoring/serverfn/projectDismissFn";
import { projectBuildFn } from "~/project-authoring/serverfn/projectBuildFn";
import { projectBuildVersionFn } from "~/project-authoring/serverfn/projectBuildVersionFn";

// These addresses identify old scenario inputs only. Production RPC addresses come from Start.
const operations: Readonly<Record<string, unknown>> = {
	"/api/client/open": clientOpenFn,
	"/api/client/close": clientCloseFn,
	"/api/games/list": gamesListFn,
	"/api/games/read": gamesReadFn,
	"/api/games/register": gamesRegisterFn,
	"/api/games/remove": gamesRemoveFn,
	"/api/games/release": gamesReleaseFn,
	"/api/games/install-build": gamesInstallBuildFn,
	"/api/projects/status": projectStatusFn,
	"/api/projects/idle": projectIdleFn,
	"/api/projects/list": projectListFn,
	"/api/projects/read": projectReadFn,
	"/api/projects/persistence-status": projectPersistenceStatusFn,
	"/api/projects/create": projectCreateFn,
	"/api/projects/delete": projectDeleteFn,
	"/api/projects/refresh": projectRefreshFn,
	"/api/projects/config": projectConfigFn,
	"/api/projects/items/upsert": projectItemsUpsertFn,
	"/api/projects/items/delete": projectItemsDeleteFn,
	"/api/projects/resources/metadata": projectResourcesMetadataFn,
	"/api/projects/resources/delete": projectResourcesDeleteFn,
	"/api/projects/resources/replace": projectResourcesReplaceFn,
	"/api/projects/resources/optimize": projectResourcesOptimizeFn,
	"/api/projects/notes/list": projectNotesListFn,
	"/api/projects/notes/create": projectNotesCreateFn,
	"/api/projects/notes/delete": projectNotesDeleteFn,
	"/api/projects/notes/update": projectNotesUpdateFn,
	"/api/projects/dismiss": projectDismissFn,
	"/api/projects/build": projectBuildFn,
	"/api/projects/build/version": projectBuildVersionFn,
	"/api/studio-mcp/overview": studioMcpOverviewFn,
	"/api/studio-mcp/command": studioMcpCommandFn,
	"/api/studio-mcp/context/set": studioMcpContextSetFn,
	"/api/studio-mcp/context/clear": studioMcpContextClearFn,
	"/api/studio-mcp/result": studioMcpResultFn,
	"/api/preferences/accent/read": preferencesAccentReadFn,
	"/api/preferences/accent/write": preferencesAccentWriteFn,
	"/api/preferences/cheats/read": preferencesCheatsReadFn,
	"/api/preferences/cheats/write": preferencesCheatsWriteFn,
	"/api/preferences/sound/read": preferencesSoundReadFn,
	"/api/preferences/sound/write": preferencesSoundWriteFn,
	"/api/preferences/last-played/read": preferencesLastPlayedReadFn,
	"/api/preferences/last-played/write": preferencesLastPlayedWriteFn,
	"/api/diagnostics/batch": diagnosticsBatchFn,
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
			if (url.pathname === "/api/media/game") return handleGameMediaFn(request);
			if (url.pathname === "/api/media/studio") return handleStudioMediaFn(request);
			if (
				[
					"/api/mcp",
					"/api/mcp/status",
					"/api/artworks/atlas",
				].includes(url.pathname) ||
				url.pathname.startsWith("/.well-known/") ||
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
					const result = await invokeServerFunctionTestFn(savesReadFn, request, {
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
						url.pathname.endsWith("/write") ? savesWriteFn : savesRestoreFn,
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
					url.pathname.endsWith("/list") ? savesListFn : savesClearFn,
					request,
					await request.json(),
				);
			}
			if (url.pathname === "/api/studio/resources/import")
				return handleResourceImportFn({
					local,
					request,
				});
			if (url.pathname === "/api/studio/resources/replace")
				return handleResourceReplaceFn({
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
