import { Effect } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { createBackendClientsFx } from "~/application-backend/fx/createBackendClientsFx";
import type { LocalBackend } from "~/application-backend/service/LocalBackend";
import type { GameBackend } from "~/game-catalog/service/GameBackend";
import type { BackendClients } from "~/application-backend/service/BackendClients";
import { createLocalTestApiFn } from "./createLocalTestApiFn";

/** Domain transport suites select only the concrete capabilities they exercise. */
export const createDataApiTestFn = (
	input: Partial<LocalBackend["preferences"]> &
		Partial<LocalBackend["diagnosticDelivery"]> & {
			readonly games?: GameBackend;
			readonly saves?: LocalBackend["saves"];
			readonly clients?: BackendClients;
			readonly clientId?: string;
			readonly releaseClientFn?: (id: string) => Promise<void>;
			readonly isClientActiveFn?: (id: string) => boolean;
		} = {},
) => {
	const unusedFx = Effect.die("Unexpected test host capability.");
	const preferences = {
		graphicsPreferences: {
			readFx: unusedFx,
			writeFx: () => unusedFx,
		},
		simpleModePreferences: {
			readFx: unusedFx,
			writeFx: () => unusedFx,
		},
		gameOnboardingPreferences: {
			readWriteRevisionFn: () => 0,
			acknowledgeIfUnchangedFx: () => Effect.void,
			readFx: unusedFx,
			writeFx: () => unusedFx,
		},
		cursorSizePreferences: {
			readFx: unusedFx,
			writeFx: () => unusedFx,
		},
		gameLanguagePreferences: {
			readFx: unusedFx,
			writeFx: () => unusedFx,
		},
		appearancePreferences: {
			readAccentFx: unusedFx,
		},
		cheatPreferences: {
			readFx: unusedFx,
			writeFx: () => unusedFx,
		},
		soundPreferences: {
			readFx: unusedFx,
			writeVolumeFx: () => unusedFx,
		},
		launcherPreferences: {
			readLastPackageIdFx: unusedFx,
			writeLastPackageIdFx: () => unusedFx,
		},
	};
	const base: LocalBackend = {
		clients: input.clients ?? Effect.runSync(createBackendClientsFx()),
		runPromiseFn: (fx, options) =>
			Effect.runPromise(fx.pipe(Effect.provide(NodeServices.layer)), options),
		releaseClientFn: input.releaseClientFn ?? (async () => {}),
		games: {
			listFx: unusedFx,
			readFx: () => unusedFx,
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
			writeIncidentFx: () => unusedFx,
		},
		preferences,
	};
	const clientId = input.clientId ?? "client";
	Effect.runSync(base.clients.openFx(clientId, () => Effect.void));
	const client = base.clients.readFn(clientId) ?? base.clients.connectFn(clientId);
	const local: LocalBackend = {
		...base,
		games: {
			...base.games,
			...input.games,
		},
		preferences: {
			...base.preferences,
			...input,
		},
		diagnosticDelivery: {
			diagnostics: input.diagnostics ?? base.diagnosticDelivery.diagnostics,
			writeIncidentFx: input.writeIncidentFx ?? base.diagnosticDelivery.writeIncidentFx,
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
