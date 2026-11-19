import {
	fetchServerFunctionTestFn,
	invokeServerFunctionTestFn,
} from "~test/application-backend/serverfn/mockStartServerFunctions";
import { clientOpenFn } from "~/application-backend/serverfn/clientOpenFn";
import { clientCloseFn } from "~/application-backend/serverfn/clientCloseFn";
import { gamesListFn } from "~/game-catalog/serverfn/gamesListFn";
import { gamesReadFn } from "~/game-catalog/serverfn/gamesReadFn";
import { gamesRegisterFn } from "~/game-catalog/serverfn/gamesRegisterFn";
import { gamesRemoveFn } from "~/game-catalog/serverfn/gamesRemoveFn";
import { gamesReleaseFn } from "~/game-catalog/serverfn/gamesReleaseFn";
import { savesReadFn } from "~/game-persistence/serverfn/savesReadFn";
import { savesWriteFn } from "~/game-persistence/serverfn/savesWriteFn";
import { savesRestoreFn } from "~/game-persistence/serverfn/savesRestoreFn";
import { savesListFn } from "~/game-persistence/serverfn/savesListFn";
import { savesClearFn } from "~/game-persistence/serverfn/savesClearFn";
import { preferencesAccentReadFn } from "~/application-backend/serverfn/preferencesAccentReadFn";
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
import { handleGameMediaFn } from "~/resource-delivery/handler/handleGameMediaFn";

// These addresses identify old scenario inputs only. Production RPC addresses come from Start.
const operations: Readonly<Record<string, unknown>> = {
	"/api/client/open": clientOpenFn,
	"/api/client/close": clientCloseFn,
	"/api/games/list": gamesListFn,
	"/api/games/read": gamesReadFn,
	"/api/games/register": gamesRegisterFn,
	"/api/games/remove": gamesRemoveFn,
	"/api/games/release": gamesReleaseFn,
	"/api/preferences/accent/read": preferencesAccentReadFn,
	"/api/preferences/cheats/read": preferencesCheatsReadFn,
	"/api/preferences/cheats/write": preferencesCheatsWriteFn,
	"/api/preferences/sound/read": preferencesSoundReadFn,
	"/api/preferences/sound/write": preferencesSoundWriteFn,
	"/api/preferences/last-played/read": preferencesLastPlayedReadFn,
	"/api/preferences/last-played/write": preferencesLastPlayedWriteFn,
	"/api/diagnostics/batch": diagnosticsBatchFn,
};

const handleSaveRequestFn = async (request: Request, url: URL) => {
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
			// biome-ignore lint/plugin/review-if-heavy-block: The fixture admits explicit routes before falling back to the declared server-function map.
			if (url.pathname.startsWith("/api/saves/")) return handleSaveRequestFn(request, url);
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
