import { Effect } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { createBackendClientsFx } from "~/client/fx/createBackendClientsFx";
import type { GameLocalBackend } from "~/server/service/GameLocalBackend";
import { GameLocalBackendBrand } from "~/server/constant/GameLocalBackendBrand";
import type { GameBackend } from "~/game-catalog/service/GameBackend";
import type { BackendClients } from "~/client/service/BackendClients";
import { createLocalTestApiFn } from "./createLocalTestApiFn";

/** Domain transport suites select only the concrete capabilities they exercise. */
export const createDataApiTestFn = (
	input: Partial<GameLocalBackend["diagnosticDelivery"]> & {
		readonly preferences?: GameLocalBackend["preferences"];
		readonly games?: GameBackend;
		readonly saves?: GameLocalBackend["saves"];
		readonly clients?: BackendClients;
		readonly clientId?: string;
		readonly releaseClientFn?: (id: string) => Promise<void>;
		readonly isClientActiveFn?: (id: string) => boolean;
	} = {},
) => {
	const unusedFx = Effect.die("Unexpected test host capability.");
	const preferences: GameLocalBackend["preferences"] = {
		readFx: unusedFx,
		updateFx: () => unusedFx,
	};
	const base: GameLocalBackend = {
		[GameLocalBackendBrand]: true,
		clients: input.clients ?? Effect.runSync(createBackendClientsFx()),
		runPromiseFn: (fx, options) =>
			Effect.runPromise(fx.pipe(Effect.provide(NodeServices.layer)), options),
		releaseClientFn: input.releaseClientFn ?? (async () => {}),
		games: {
			listFx: unusedFx,
			readFx: () => unusedFx,
			readTutorialFx: () => unusedFx,
			importFx: () => unusedFx,
			removeFx: () => unusedFx,
			releaseResourcesFx: () => unusedFx,
			releaseConsumerFx: () => unusedFx,
			closeFx: unusedFx,
			readResourceFn: () => undefined,
		},
		saves: input.saves ?? {
			readFx: () => unusedFx,
			writeFx: () => unusedFx,
			clearFx: () => unusedFx,
			listFx: () => unusedFx,
			restoreFx: () => unusedFx,
		},
		diagnosticDelivery: {
			diagnostics: {
				writeFx: () => unusedFx,
				writeApplicationFx: () => unusedFx,
			},
		},
		preferences,
	};
	const clientId = input.clientId ?? "client";
	Effect.runSync(base.clients.openFx(clientId, () => Effect.void));
	const client = base.clients.readFn(clientId) ?? base.clients.connectFn(clientId);
	const local: GameLocalBackend = {
		...base,
		games: {
			...base.games,
			...input.games,
		},
		preferences: input.preferences ?? base.preferences,
		diagnosticDelivery: {
			diagnostics: input.diagnostics ?? base.diagnosticDelivery.diagnostics,
		},
	};
	let admittedLocal = local;
	if (input.isClientActiveFn !== undefined) {
		const isActiveFn = input.isClientActiveFn;
		admittedLocal = {
			...local,
			clients: {
				...local.clients,
				isActiveFn: (id) => base.clients.isActiveFn(id) && isActiveFn(id),
			},
		};
	}
	const api = createLocalTestApiFn(admittedLocal);
	const fetchFn = (request: Request) => {
		const headers = new Headers(request.headers);
		if (!headers.has("x-serakki-client")) headers.set("x-serakki-client", clientId);
		if (!headers.has("x-serakki-generation"))
			headers.set("x-serakki-generation", client.generation);
		return api.fetch(
			new Request(request, {
				headers,
			}),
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
		client,
		backend: admittedLocal,
	};
};
