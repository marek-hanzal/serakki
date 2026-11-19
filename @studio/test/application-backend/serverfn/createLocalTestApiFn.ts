import {
	fetchServerFunctionTestFn,
	invokeServerFunctionTestFn,
} from "~test/application-backend/serverfn/mockStartServerFunctions";
import { studioMcpResultFn } from "~studio/authoring-mcp/serverfn/studioMcpResultFn";
import { studioMcpContextClearFn } from "~studio/authoring-mcp/serverfn/studioMcpContextClearFn";
import { studioMcpContextSetFn } from "~studio/authoring-mcp/serverfn/studioMcpContextSetFn";
import { studioMcpCommandFn } from "~studio/authoring-mcp/serverfn/studioMcpCommandFn";
import { studioMcpOverviewFn } from "~studio/authoring-mcp/serverfn/studioMcpOverviewFn";
import { clientOpenFn } from "~studio/application-backend/serverfn/clientOpenFn";
import { clientCloseFn } from "~studio/application-backend/serverfn/clientCloseFn";
import { preferencesAccentReadFn } from "~studio/application-backend/serverfn/preferencesAccentReadFn";
import { preferencesSoundReadFn } from "~studio/application-backend/serverfn/preferencesSoundReadFn";
import { preferencesSoundWriteFn } from "~studio/application-backend/serverfn/preferencesSoundWriteFn";
import { diagnosticsBatchFn } from "~studio/application-backend/serverfn/diagnosticsBatchFn";
import { Effect } from "effect";
import { type LocalBackend } from "~studio/application-backend/service/LocalBackend";
import { installLocalBackendFx } from "~studio/application-backend/fx/installLocalBackendFx";
import { handleBackendEventsFn } from "~studio/application-backend/handler/handleBackendEventsFn";
import { handleMcpRequestFn } from "~studio/authoring-mcp/handler/handleMcpRequestFn";
import { handleStudioMediaFn } from "~studio/resource-delivery/handler/handleStudioMediaFn";
import { handleResourceImportFn } from "~studio/resource-authoring/handler/handleResourceImportFn";
import { handleResourceReplaceFn } from "~studio/resource-authoring/handler/handleResourceReplaceFn";

import { projectStatusFn } from "~studio/project-authoring/serverfn/projectStatusFn";
import { projectIdleFn } from "~studio/project-authoring/serverfn/projectIdleFn";
import { projectListFn } from "~studio/project-authoring/serverfn/projectListFn";
import { projectReadFn } from "~studio/project-authoring/serverfn/projectReadFn";
import { projectPersistenceStatusFn } from "~studio/project-authoring/serverfn/projectPersistenceStatusFn";
import { projectCreateFn } from "~studio/project-authoring/serverfn/projectCreateFn";
import { projectDeleteFn } from "~studio/project-authoring/serverfn/projectDeleteFn";
import { projectRefreshFn } from "~studio/project-authoring/serverfn/projectRefreshFn";
import { projectConfigFn } from "~studio/project-authoring/serverfn/projectConfigFn";
import { projectItemsUpsertFn } from "~studio/project-authoring/serverfn/projectItemsUpsertFn";
import { projectItemsDeleteFn } from "~studio/project-authoring/serverfn/projectItemsDeleteFn";
import { projectResourcesMetadataFn } from "~studio/project-authoring/serverfn/projectResourcesMetadataFn";
import { projectResourcesDeleteFn } from "~studio/project-authoring/serverfn/projectResourcesDeleteFn";
import { projectResourcesReplaceFn } from "~studio/project-authoring/serverfn/projectResourcesReplaceFn";
import { projectResourcesOptimizeFn } from "~studio/project-authoring/serverfn/projectResourcesOptimizeFn";
import { projectNotesListFn } from "~studio/project-authoring/serverfn/projectNotesListFn";
import { projectNotesCreateFn } from "~studio/project-authoring/serverfn/projectNotesCreateFn";
import { projectNotesDeleteFn } from "~studio/project-authoring/serverfn/projectNotesDeleteFn";
import { projectNotesUpdateFn } from "~studio/project-authoring/serverfn/projectNotesUpdateFn";
import { projectDismissFn } from "~studio/project-authoring/serverfn/projectDismissFn";
import { projectBuildFn } from "~studio/project-authoring/serverfn/projectBuildFn";
import { projectBuildVersionFn } from "~studio/project-authoring/serverfn/projectBuildVersionFn";

// These addresses identify old scenario inputs only. Production RPC addresses come from Start.
const operations: Readonly<Record<string, unknown>> = {
	"/api/client/open": clientOpenFn,
	"/api/client/close": clientCloseFn,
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
	"/api/preferences/sound/read": preferencesSoundReadFn,
	"/api/preferences/sound/write": preferencesSoundWriteFn,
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
			if (url.pathname === "/api/media/studio") return handleStudioMediaFn(request, local);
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
			// biome-ignore lint/plugin/review-if-heavy-block: The fixture admits explicit routes before falling back to the declared server-function map.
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
