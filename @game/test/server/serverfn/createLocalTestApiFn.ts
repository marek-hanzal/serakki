import {
	fetchServerFunctionTestFn,
	invokeServerFunctionTestFn,
	invokeServerRouteTestFn,
} from "~test/server/serverfn/mockStartServerFunctions";
import { clientOpenFn } from "~/client/serverfn/clientOpenFn";
import { clientCloseFn } from "~/client/serverfn/clientCloseFn";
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
import { diagnosticsBatchFn } from "~/diagnostics/serverfn/diagnosticsBatchFn";
import { type GameLocalBackend } from "~/server/service/GameLocalBackend";
import { Route as EventsRoute } from "~/@routes/api/events";
import { Route as GameMediaRoute } from "~/@routes/api/media/game";

// These addresses identify old scenario inputs only. Production RPC addresses come from Start.
const operations: Readonly<Record<string, unknown>> = {
	"/api/client/open": clientOpenFn,
	"/api/client/close": clientCloseFn,
	"/api/games/list": gamesListFn,
	"/api/games/read": gamesReadFn,
	"/api/games/register": gamesRegisterFn,
	"/api/games/remove": gamesRemoveFn,
	"/api/games/release": gamesReleaseFn,
	"/api/diagnostics/batch": diagnosticsBatchFn,
};

const handleSaveRequestFn = async (
	request: Request,
	url: URL,
	serverHost: {
		readonly local: GameLocalBackend;
	},
) => {
	const packageId = url.searchParams.has("packageId")
		? JSON.parse(url.searchParams.get("packageId") ?? "null")
		: undefined;
	const slot = url.searchParams.get("slot") ?? undefined;
	if (url.pathname === "/api/saves/read") {
		const result = await invokeServerFunctionTestFn(
			savesReadFn,
			request,
			{
				packageId,
				slot,
			},
			serverHost,
		);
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
			serverHost,
		);
	return invokeServerFunctionTestFn(
		url.pathname.endsWith("/list") ? savesListFn : savesClearFn,
		request,
		await request.json(),
		serverHost,
	);
};

/** One native host fixture; actual declared server functions own validation and admission. */
export const createLocalTestApiFn = (local: GameLocalBackend) => {
	const serverHost = {
		local,
	};
	const fetchFn = async (request: Request): Promise<Response> => {
		if (request.headers.has("x-serakki-test-function"))
			return await fetchServerFunctionTestFn(request, serverHost);
		const url = new URL(request.url);
		if (url.pathname === "/api/events")
			return invokeServerRouteTestFn(EventsRoute, request, serverHost);
		if (url.pathname === "/api/media/game")
			return invokeServerRouteTestFn(GameMediaRoute, request, serverHost);
		if (url.pathname.startsWith("/api/saves/"))
			return handleSaveRequestFn(request, url, serverHost);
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
			serverHost,
		);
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
