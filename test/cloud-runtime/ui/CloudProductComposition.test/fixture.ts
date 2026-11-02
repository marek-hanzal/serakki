import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { vi } from "vitest";
import { Effect, Layer } from "effect";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createBrowserRendererLifecycleFx } from "~/application-runtime/fx/createBrowserRendererLifecycleFx";
import { StudioLayer } from "~/authoring-session/layer/StudioLayer";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { UnavailableStudioProjectRepository } from "~test/support/createTestRendererRuntime";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { GameEngineResourceLayer } from "~/installed-game/layer/GameEngineResourceLayer";
import { makeResource } from "../../../installed-game/service/GameEngineResourceFx.test/fixture";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import { MyCatalog } from "~/my/service/MyCatalog";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";

export const createCloudHostFixtureFn = () => {
	const lifecycle = Effect.runSync(createBrowserRendererLifecycleFx());
	const sound = {
		master: 42,
		music: 23,
		sfx: 12,
	};
	const soundReadFn = vi.fn();
	const cheatReadFn = vi.fn();
	const savedFn = vi.fn();
	const created: object[] = [];
	const project = {
		projectId: "cloud.project",
		title: "Cloud authoring",
		revision: 1,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		config: prepareGameConfigFn(studioTestPayload.config),
		resources: studioTestResources,
	};
	const auth: BrowserAuth = {
		user: {
			id: "cloud-player",
			email: "cloud@example.test",
		},
		fetchFn: fetch,
		isRevokedFn: () => false,
		signOutFx: Effect.void,
	};
	const dataLayer = Layer.mergeAll(
		Layer.succeed(BackendConnection, {
			baseUrl: "https://api.example.test",
			fetchFn: auth.fetchFn,
			readyFx: Effect.void,
			subscribeSessionReplacedFn: () => () => {},
		}),
		Layer.succeed(MyCatalog, {
			readEntitlementsFx: Effect.succeed([]),
			readFx: Effect.die("Account entry must not read public catalogs."),
			refreshFx: Effect.die("Account entry must not reconcile purchases."),
			invalidateFx: Effect.void,
			createCheckoutFx: () => Effect.die("Account entry must not start Checkout."),
		}),
		Layer.succeed(RendererLifecycle, lifecycle),
		Layer.succeed(
			TickClockFx,
			Effect.sync(() => performance.now()),
		),
		Layer.succeed(ApplicationDiagnostics, {
			writeApplicationLogFx: () => Effect.void,
			writeDiagnosticRecordFx: () => Effect.void,
		}),
		Layer.succeed(ProjectResourceUrls, {
			openSessionFx: Effect.succeed({
				readUrlFn: ({ resourceUid }) => `memory:${resourceUid}`,
			}),
		} satisfies ProjectResourceUrls),
		Layer.succeed(ProjectRepository, {
			...UnavailableStudioProjectRepository,
			readProjectFx: (id) => Effect.succeed(id === project.projectId ? project : null),
			listNotesFx: () => Effect.succeed([]),
			awaitIdleFx: Effect.void,
		}),
		Layer.succeed(SimpleModePreferences, {
			readFx: Effect.succeed(false),
			writeFx: () => Effect.void,
		}),
		Layer.succeed(SoundPreferences, {
			readFx: Effect.sync(soundReadFn).pipe(Effect.as(sound)),
			writeVolumeFx: () => Effect.void,
		}),
		Layer.succeed(CheatAvailabilityPreferences, {
			readFx: Effect.sync(cheatReadFn).pipe(Effect.as(true)),
			writeFx: () => Effect.void,
		}),
		// This player has finished the tutorial; the fixture pack has no letter to acknowledge.
		Layer.succeed(GameOnboardingPreferences, {
			readWriteRevisionFn: () => 0,
			acknowledgeIfUnchangedFx: () => Effect.void,
			readFx: Effect.succeed(true),
			writeFx: () => Effect.die("Product navigation must not acknowledge the tutorial."),
		}),
		Layer.succeed(GameDirectoryStorage, {
			listFx: Effect.succeed([
				{
					packageId: "cloud-game",
					filename: "cloud-game",
					source: "user" as const,
					overridesBundled: false,
					contentHash: "cloud-hash",
					title: "Cloud game",
					version: "1.0",
					serakki: studioTestPayload.serakki,
					projectRevision: 1,
				},
			]),
			readFx: (packageId) =>
				Effect.succeed(
					packageId !== "cloud-game"
						? []
						: [
								{
									packageId: "cloud-game",
									filename: "cloud-game",
									source: "user" as const,
									overridesBundled: false,
									contentHash: "cloud-hash",
									title: "Cloud game",
									version: "1.0",
									serakki: studioTestPayload.serakki,
									projectRevision: 1,
									config: {
										...studioTestPayload.config,
										meta: {
											...studioTestPayload.config.meta,
											id: "cloud-game",
										},
									},
									resources: studioTestResources.map(({ uid, type }) => ({
										uid,
										type,
										url: `https://media.example.test/${uid}.avif`,
									})),
								},
							],
				),
			removeFx: () => Effect.void,
		}),
		Layer.succeed(GameSaveStorage, {
			readFx: () => Effect.succeed(null),
			clearFx: () => Effect.void,
			writeFx: () => Effect.void,
			listFx: () => Effect.succeed([]),
			restoreFx: () => Effect.void,
		}),
	);
	const hostLayer = Layer.mergeAll(
		StudioLayer.pipe(Layer.provideMerge(dataLayer)),
		GameEngineResourceLayer({
			createResourceFx: () =>
				Effect.sync(() => {
					const resource = makeResource({
						packageId: "cloud-game",
						disposeFx: Effect.sync(savedFn),
					});
					created.push(resource);
					return resource;
				}),
			clearSaveFx: () => Effect.void,
		}),
	).pipe(Layer.provideMerge(dataLayer));

	return {
		lifecycle,
		sound,
		soundReadFn,
		cheatReadFn,
		savedFn,
		created,
		project,
		auth,
		hostLayer,
	};
};
