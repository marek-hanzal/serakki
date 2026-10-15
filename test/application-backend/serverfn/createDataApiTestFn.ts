import { Effect } from "effect";
import type { ApplicationBackend } from "~/application-backend/service/ApplicationBackend";
import type { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import type { BackendClients } from "~/application-backend/service/BackendClients";
import type { ServerOwnership } from "~/authoring-mcp/http/createEditorMcpOwnershipFx";
import type { EditorMcpBackend } from "~/authoring-mcp/service/EditorMcpBackend";
import { createApplicationApiTestHarnessFx } from "~test/application-backend/fx/createApplicationApiFx.test/createApplicationApiTestHarnessFx";
import { createLocalTestApiFn } from "./createLocalTestApiFn";

const unusedFx = Effect.die("Unexpected test host capability.");
const ownership: ServerOwnership = {
	handleRequestFn: () => false,
	readLocalStatusFn: () => ({
		type: "inactive",
	}),
	readOverviewFx: unusedFx,
	publishOverviewFx: unusedFx,
	configureFx: () => unusedFx,
	startLocalFx: unusedFx,
	stopLocalFx: unusedFx,
	startRemoteFx: unusedFx,
	stopRemoteFx: unusedFx,
	resetRemoteAuthFx: unusedFx,
	readProjectContextFn: () => undefined,
	setProjectContextFn: () => {},
	clearProjectContextFn: () => {},
	resetProjectContextFn: () => {},
	closeFx: Effect.void,
	closeSyncFn: () => {},
};

/** Domain transport suites select only the concrete capabilities they exercise. */
export const createDataApiTestFn = (
	input: Omit<Partial<ApplicationBackend>, "projectBackend"> & {
		readonly projectBackend?: ProjectBackend;
		readonly clients?: BackendClients;
		readonly mcpBackend?: EditorMcpBackend;
		readonly clientId?: string;
		readonly isClientActiveFn?: (id: string) => boolean;
	} = {},
) => {
	const initial = Effect.runSync(
		createApplicationApiTestHarnessFx(
			ownership,
			input.projectBackend?.ownership ??
				input.editorProjects ?? {
					type: "unavailable",
					message: "Unused native Editor.",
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
	const local = {
		...base,
		games: {
			...base.games,
			...input.games,
		},
		projectBackend: input.projectBackend ?? base.projectBackend,
		mcpBackend: input.mcpBackend ?? base.mcpBackend,
		backend: {
			...base.backend,
			...input,
			projectBackend: input.projectBackend ?? base.backend.projectBackend,
		},
	};
	if (input.isClientActiveFn !== undefined) {
		const isActiveFn = input.isClientActiveFn;
		local.clients = {
			...local.clients,
			isActiveFn: (id) => base.clients.isActiveFn(id) && isActiveFn(id),
		};
	}
	const api = createLocalTestApiFn(local);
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
		backend: local,
	};
};
