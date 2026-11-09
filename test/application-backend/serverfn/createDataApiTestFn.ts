import { Effect } from "effect";
import type { LocalBackend } from "~/application-backend/service/LocalBackend";
import type { GameBackend } from "~/game-catalog/service/GameBackend";
import type { StudioProjectServiceOwnership } from "~/project-authoring/service/StudioProjectServiceOwnership";
import type { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import type { BackendClients } from "~/application-backend/service/BackendClients";
import type { createStudioMcpOwnershipFx } from "~/authoring-mcp/fx/createStudioMcpOwnershipFx";
import type { StudioMcpBackend } from "~/authoring-mcp/service/StudioMcpBackend";
import { createApplicationApiTestHarnessFx } from "~test/application-backend/fx/createApplicationApiFx.test/createApplicationApiTestHarnessFx";
import { createLocalTestApiFn } from "./createLocalTestApiFn";

const unusedFx = Effect.die("Unexpected test host capability.");
const ownership: createStudioMcpOwnershipFx.Output = {
	handleRequestFn: () => false,
	readLocalStatusFn: () => ({
		type: "inactive",
	}),
	readOverviewFx: unusedFx,
	publishOverviewFx: unusedFx,
	startLocalFx: unusedFx,
	stopLocalFx: unusedFx,
	captureBuildFx: (_projectId, buildFx) => buildFx,
	readProjectContextFn: () => undefined,
	setProjectContextFn: () => {},
	clearProjectContextFn: () => {},
	resetProjectContextFn: () => {},
	closeFx: Effect.void,
	closeSyncFn: () => {},
};

/** Domain transport suites select only the concrete capabilities they exercise. */
export const createDataApiTestFn = (
	input: Partial<LocalBackend["preferences"]> &
		Partial<LocalBackend["diagnosticDelivery"]> & {
			readonly games?: GameBackend;
			readonly saves?: LocalBackend["saves"];
			readonly studioProjects?: StudioProjectServiceOwnership;
			readonly projectBackend?: ProjectBackend;
			readonly clients?: BackendClients;
			readonly mcpBackend?: StudioMcpBackend;
			readonly clientId?: string;
			readonly isClientActiveFn?: (id: string) => boolean;
		} = {},
) => {
	const initial = Effect.runSync(
		createApplicationApiTestHarnessFx(
			ownership,
			input.projectBackend?.ownership ??
				input.studioProjects ?? {
					type: "unavailable",
					message: "Unused native Studio.",
				},
			{
				clients: input.clients,
				saves: input.saves,
				projectBackend: input.projectBackend,
			},
		),
	);
	const base = initial.backend;
	const clientId = input.clientId ?? "client";
	Effect.runSync(base.clients.openFx(clientId, () => Effect.void));
	const client = base.clients.readFn(clientId) ?? base.clients.connectFn(clientId);
	const local: LocalBackend = {
		...base,
		games: {
			...base.games,
			...input.games,
		},
		projectBackend: input.projectBackend ?? base.projectBackend,
		mcpBackend: input.mcpBackend ?? base.mcpBackend,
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
