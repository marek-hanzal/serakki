import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
// @vitest-environment jsdom
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { GameLanguagePreferences } from "~/game-language/service/GameLanguagePreferences";
import { Effect, SubscriptionRef } from "effect";
import { beforeEach, expect, it, vi } from "vitest";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererGraphicsUnavailableError } from "~/application-shell/error/RendererGraphicsUnavailableError";
import { StudioBoardGameResource } from "~/studio-board/service/StudioBoardGameResource";
import { createStudioBoardGameResourceFx } from "~/studio-board/fx/createStudioBoardGameResourceFx";
import { StudioUnsavedChanges } from "~/authoring-session/service/StudioUnsavedChanges";
import { createStudioUnsavedChangesOwnerFx } from "~/authoring-session/fx/createStudioUnsavedChangesOwnerFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { StudioProjectHost } from "~/project-authoring/service/StudioProjectHost";
import { bootstrapRendererFx } from "~/renderer-bootstrap/fx/bootstrapRendererFx";
import { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";
import { defaultGraphicsSettings } from "~/application-settings/constant/defaultGraphicsSettings";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createBrowserRendererLifecycleFx } from "~/application-runtime/fx/createBrowserRendererLifecycleFx";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

const probes = vi.hoisted(() => ({
	graphicsFx: vi.fn(),
	catalogFx: vi.fn(),
	bridgeFx: vi.fn(),
	shutdownFn: vi.fn(),
}));
vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {},
}));
vi.mock("~/site-playground/fn/readWebsiteImageSourceFn", () => ({
	readWebsiteImageSourceFn: () => "",
}));
vi.mock("~/site-playground/fn/readWebsiteResourceUrlFn", () => ({
	readWebsiteResourceUrlFn: () => "",
}));
vi.mock("~/site-shell/ui/SiteShell", () => ({
	SiteShell: () => null,
}));
vi.mock("~/site-home/ui/Home", () => ({
	Home: () => null,
}));
vi.mock("~/registration/ui/Registration", () => ({
	Registration: () => null,
}));
vi.mock("~/tile-rendering/fx/readGraphicsAvailabilityFx", () => ({
	readGraphicsAvailabilityFx: probes.graphicsFx,
}));
vi.mock("~/game-catalog/fx/bootstrapGameDirectoryCatalogFx", () => ({
	bootstrapGameDirectoryCatalogFx: probes.catalogFx,
}));
vi.mock("~/authoring-mcp/fx/createClientStudioMcpRequestBridgeFx", () => ({
	createClientStudioMcpRequestBridgeFx: probes.bridgeFx,
}));

vi.mock("~/launcher/fx/bootstrapLauncherFx", () => ({
	bootstrapLauncherFx: () => Effect.void,
}));
vi.mock("~/application-runtime/fx/bootstrapRendererLifecycleFx", () => ({
	bootstrapRendererLifecycleFx: () => Effect.void,
}));

beforeEach(() => {
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: undefined,
	});
	probes.graphicsFx.mockReturnValue(Effect.succeed(true));
	probes.catalogFx.mockReturnValue(Effect.void);
	probes.bridgeFx.mockReturnValue(
		Effect.succeed({
			shutdownFx: Effect.sync(probes.shutdownFn),
		}),
	);
});

const createOwnersFn = () => ({
	board: Effect.runSync(
		createStudioBoardGameResourceFx({
			createResourceFx: () => Effect.die("Bootstrap proof creates no Board."),
		}).pipe(
			Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
			Effect.provideService(ApplicationDiagnostics, {
				writeApplicationLogFx: () => Effect.void,
				writeDiagnosticRecordFx: () => Effect.void,
			}),
			Effect.provideService(ProjectResourceUrls, {
				openSessionFx: Effect.die("Bootstrap proof opens no resource session."),
			}),
		),
	),
	unsaved: Effect.runSync(createStudioUnsavedChangesOwnerFx()),
	writeAdmission: Effect.runSync(createProjectWriteAdmissionFx),
});
const runBootstrapFn = (
	owners: ReturnType<typeof createOwnersFn>,
	localEvents?: BackendConnection.LocalEvents,
) =>
	Effect.runPromise(
		bootstrapRendererFx(
			Effect.runSync(
				createSerakkiRouterFx({
					pendingComponent: LoadingScreen,
					rendererRuntime: RendererRuntime,
				}),
			),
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
			Effect.provideService(SimpleModePreferences, {
				readFx: Effect.succeed(false),
				writeFx: () => Effect.void,
			}),
			Effect.provideService(GraphicsPreferences, {
				readFx: Effect.succeed(defaultGraphicsSettings),
				writeFx: () => Effect.void,
			}),
			Effect.provideService(GameDirectoryCatalog, {
				awaitIdleFx: Effect.void,
				state: Effect.runSync(
					SubscriptionRef.make<GameDirectoryCatalog.State>({
						type: "loading",
					}),
				),
				refreshFx: Effect.die("Catalog producer is isolated by this bootstrap proof."),
				importFileFx: () => Effect.die("Bootstrap imports no Game."),
				installFx: () => Effect.die("Bootstrap installs no Game."),
				removeFx: () => Effect.die("Bootstrap removes no Game."),
			}),
			Effect.provideService(
				RendererLifecycle,
				Effect.runSync(createBrowserRendererLifecycleFx()),
			),
			Effect.provideService(WindowModePreferences, {
				readFx: Effect.succeed("default" as const),
				writeFx: () => Effect.die("This browser bootstrap has no native window."),
				subscribeFx: () => Effect.die("This browser bootstrap has no native window."),
			}),
			Effect.provideService(GameLanguagePreferences, {
				readFx: Effect.succeed("en" as const),
				writeFx: () => Effect.die("This bootstrap proof does not change language."),
			}),
			Effect.provideService(StudioProjectHost, {
				readServiceStatusFx: Effect.succeed({
					type: "ready" as const,
				}),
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

it("fails product graphics admission before catalog or Studio producers start", async () => {
	probes.graphicsFx.mockReturnValue(Effect.succeed(false));
	await expect(runBootstrapFn(createOwnersFn())).rejects.toBeInstanceOf(
		RendererGraphicsUnavailableError,
	);
	expect(probes.catalogFx).not.toHaveBeenCalled();
	expect(probes.bridgeFx).not.toHaveBeenCalled();
});
