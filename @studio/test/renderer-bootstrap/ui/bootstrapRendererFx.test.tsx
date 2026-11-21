import { routeTree } from "~studio/routeTree.gen";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
// @vitest-environment jsdom
import { IdleBackendEvents } from "~test/support/IdleBackendEvents";
import { LoadingScreen } from "~/primitive/ui/LoadingScreen";
import { resolveRouteViewTransitionTypesFx } from "~studio/application-shell/fx/resolveRouteViewTransitionTypesFx";
import { Effect } from "effect";
import { beforeEach, expect, it, vi } from "vitest";
import { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererGraphicsUnavailableError } from "~/application-shell/error/RendererGraphicsUnavailableError";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { createStudioUnsavedChangesOwnerFx } from "~studio/authoring-session/fx/createStudioUnsavedChangesOwnerFx";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { createProjectWriteAdmissionFx } from "~studio/project-authoring/fx/createProjectWriteAdmissionFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { bootstrapRendererFx } from "~studio/renderer-bootstrap/fx/bootstrapRendererFx";
import { GraphicsPreferences } from "~studio/application-settings/service/GraphicsPreferences";
import { defaultGraphicsSettings } from "~/application-settings/constant/defaultGraphicsSettings";
import { CursorSizePreferences } from "~studio/application-settings/service/CursorSizePreferences";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

const probes = vi.hoisted(() => ({
	graphicsFx: vi.fn(),
	bridgeFx: vi.fn(),
	shutdownFn: vi.fn(),
}));
vi.mock("~/tile-rendering/fx/readGraphicsAvailabilityFx", () => ({
	readGraphicsAvailabilityFx: probes.graphicsFx,
}));
vi.mock("~studio/studio-command/fx/createClientStudioCommandBridgeFx", () => ({
	createClientStudioCommandBridgeFx: probes.bridgeFx,
}));

vi.mock("~studio/launcher/fx/bootstrapLauncherFx", () => ({
	bootstrapLauncherFx: () => Effect.void,
}));
vi.mock("~/application-runtime/fx/bootstrapRendererLifecycleFx", () => ({
	bootstrapRendererLifecycleFx: () => Effect.void,
}));

beforeEach(() => {
	Object.defineProperty(window, "serakkiStudio", {
		configurable: true,
		value: undefined,
	});
	probes.graphicsFx.mockReturnValue(Effect.succeed(true));
	probes.bridgeFx.mockReturnValue(
		Effect.succeed({
			shutdownFx: Effect.sync(probes.shutdownFn),
		}),
	);
});

const createOwnersFn = () => ({
	board: Effect.runSync(
		createStudioBoardGameResourceFx().pipe(
			Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
			Effect.provideService(ApplicationDiagnostics, {
				writeApplicationLogFx: () => Effect.void,
				writeDiagnosticRecordFx: () => Effect.void,
			}),
			Effect.provideService(ProjectResourceUrls, {
				openSessionFx: () => Effect.die("Bootstrap proof opens no resource session."),
			}),
		),
	),
	unsaved: Effect.runSync(createStudioUnsavedChangesOwnerFx()),
	writeAdmission: Effect.runSync(createProjectWriteAdmissionFx),
});
const runBootstrapFn = (
	owners: ReturnType<typeof createOwnersFn>,
	localEvents = IdleBackendEvents,
) =>
	Effect.runPromise(
		bootstrapRendererFx(
			Effect.runSync(
				createSerakkiRouterFx({
					routeTree,
					pendingComponent: LoadingScreen,
					rendererRuntime: RendererRuntime,
					retainAppRoutes: true,
					resolveViewTransitionTypesFx: resolveRouteViewTransitionTypesFx,
				}),
			),
			{
				onBeforeCloseFn: () => () => {},
			},
		).pipe(
			Effect.scoped,
			Effect.provideService(StudioBoardGameResource, owners.board),
			Effect.provideService(StudioUnsavedChanges, owners.unsaved),
			Effect.provideService(ProjectWriteAdmission, owners.writeAdmission),
			Effect.provideService(AtomRegistry.AtomRegistry, RendererAtomRegistry),
			Effect.provideService(CursorSizePreferences, {
				readFx: Effect.succeed(48),
				writeFx: () => Effect.void,
			}),
			Effect.provideService(GraphicsPreferences, {
				readFx: Effect.succeed(defaultGraphicsSettings),
				writeFx: () => Effect.void,
			}),
			Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
			Effect.provideService(WindowModePreferences, {
				readFx: Effect.succeed("default" as const),
				writeFx: () => Effect.die("This browser bootstrap has no native window."),
				subscribeFx: () => Effect.void,
			}),
			Effect.provideService(BackendConnection, {
				baseUrl: "/api",
				fetchFn: fetch,
				readyFx: Effect.void,
				subscribeSessionReplacedFn: () => () => undefined,
				localEvents,
			}),
		),
	);

it("wires exact scoped Studio capabilities into the local MCP producer and retires that producer", async () => {
	const owners = createOwnersFn();
	await runBootstrapFn(owners, {
		fetchFn: fetch,
		readyFx: Effect.void,
		subscribeFn: () => () => undefined,
	});
	expect(probes.bridgeFx).toHaveBeenCalledOnce();
	const props = probes.bridgeFx.mock.calls[0]?.[0];
	expect(props.owner).toBe(owners.board);
	expect(props.unsavedChanges).toBe(owners.unsaved);
	expect(props.writeAdmission).toBe(owners.writeAdmission);
	expect(probes.shutdownFn).toHaveBeenCalledOnce();
});

it("fails product graphics admission before Studio producers start", async () => {
	probes.graphicsFx.mockReturnValue(Effect.succeed(false));
	await expect(runBootstrapFn(createOwnersFn())).rejects.toBeInstanceOf(
		RendererGraphicsUnavailableError,
	);
	expect(probes.bridgeFx).not.toHaveBeenCalled();
});
