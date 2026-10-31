import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { GameIncidentSnapshotSchema } from "~/game-incident/schema/GameIncidentSnapshotSchema";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { createTestGameIncidentStorageFx } from "~test/support/fx/createTestGameIncidentStorageFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Cause, Effect, Exit } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { GameSessionFatalError } from "~/game-session/error/GameSessionFatalError";

import { installGameDiagnosticsFx } from "~/game-incident/fx/installGameDiagnosticsFx";
import { JobOwnerBusyError } from "~/line-execution/error/JobOwnerBusyError";
import { createJobTestConfig } from "~test/line-execution/support/jobTestConfig";

const originalWindow = globalThis.window;
const ownerItemId = "runtime:item:depleted-owner";
const requestIds = [
	"job:queued:1",
	"job:queued:2",
];

afterEach(() => {
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: originalWindow,
	});
});

describe("Game fatal-state diagnostics", () => {
	it("records the committed state that explains queued work blocking depletion", () => {
		const write = vi.fn<(record: DiagnosticRecordSchema.Type) => Promise<void>>((record) => {
			DiagnosticRecordSchema.parse(record);
			return Promise.resolve();
		});
		const writeIncident = vi.fn<(incident: GameIncidentWriteSchema.Type) => Promise<void>>(
			(incident) => {
				GameIncidentWriteSchema.parse(incident);
				return Promise.resolve();
			},
		);
		Object.defineProperty(globalThis, "window", {
			configurable: true,
			value: {
				serakki: {
					diagnostics: {
						writeFn: write,
						writeApplicationFn: () => Promise.resolve(),
						openDirectoryFn: () => Promise.resolve(),
						exportFn: () => Promise.resolve(false),
					},
					incident: {
						writeFn: writeIncident,
					},
				},
			},
		});
		let fatalListener: (() => void) | undefined;
		const baseConfig = createJobTestConfig();
		const ownerDefinition = {
			...baseConfig.items.forge,
			uid: "producer:finite",
			title: "Finite producer",
		};
		const config = {
			...baseConfig,
			items: {
				...baseConfig.items,
				[ownerDefinition.uid]: ownerDefinition,
			},
		};
		const transition = {
			sequence: 357,
			previousRuntime: null,
			events: [
				{
					type: "job:started",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					itemUid: ownerDefinition.uid,
					jobId: "job:last",
					ownerItemId,
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "line:finite:work",
					}),
				},
			],
			runtime: {
				cheats: {
					enabled: false,
					everEnabled: false,
					speedUpGameplay: false,
				},
				time: 720,
				currentSpace: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				spaceUidByInstance: {
					[readSpaceInstanceIdFn({
						spaceUid: "home",
					})]: "home",
				},
				items: [
					{
						id: ownerItemId,
						item: ownerDefinition,
						location: {
							scope: "board",
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x: 4,
								y: 2,
							},
						},

						revision: "revision:depleted-owner",
						remainingUnits: 0,
					},
				],
				jobs: [
					{
						id: "job:last",
						ownerItemId,
						lineUid: "line:finite:work",
						executionUid: readLineExecutionUidFn({
							type: "production",
							uid: "line:finite:work",
						}),
						durationMs: 5_000,
						remainingMs: 100,
					},
				],
				jobQueue: requestIds.map((id) => ({
					id,
					ownerItemId,
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "line:finite:work",
					}),
				})),
				defaultProductionByOwnerItemId: {
					[ownerItemId]: "line:finite:work",
				},
			},
		} satisfies CommittedTransitionSchema.Type;
		const fatal = new GameSessionFatalError({
			source: "tick",
			cause: Cause.fail(
				new JobOwnerBusyError({
					ownerItemId,
					jobIds: [],
					requestIds,
				}),
			),
		});
		const diagnostics = Effect.runSync(
			installGameDiagnosticsFx({
				...{
					directory: {
						packageId: "package:test",
						contentHash: "0".repeat(64),
						title: "Test",
						version: "1.0",
						serakki: SerakkiAppVersion,
						projectRevision: 1,
						source: "bundled",
					} satisfies GameDirectoryDescriptor,
					config: prepareGameConfigFn(config),
					restored: true,
					runRendererEffectFn: Effect.runSync,
					session: {
						readFn: () => Exit.die("No Tick in this fatal/transition fixture"),
						getFatalErrorFn: () => fatal,
						getTransitionSnapshotFn: () => transition,
						subscribeFatalErrorFn: (listener) => {
							fatalListener = listener;
							return () => undefined;
						},
						subscribeTransitionsFn: (listener) => {
							for (let sequence = 317; sequence <= 357; sequence += 1) {
								listener({
									...transition,
									sequence,
								});
							}
							return () => undefined;
						},
					},
				},
				incidentStorage: Effect.runSync(
					createTestGameIncidentStorageFx(() =>
						typeof window === "undefined"
							? undefined
							: readTestRendererApiFn()?.incident,
					),
				),
			}).pipe(
				Effect.provideService(
					ApplicationDiagnostics,
					Effect.runSync(
						createTestApplicationDiagnosticsFx(() =>
							typeof window === "undefined"
								? undefined
								: readTestRendererApiFn()?.diagnostics,
						),
					),
				),
			),
		);

		fatalListener?.();

		expect(write.mock.calls.at(-1)?.[0]).toMatchObject({
			event: "session-failed",
			data: {
				lastCommitted: {
					sequence: 357,
					events: [
						{
							type: "job:started",
							itemUid: ownerDefinition.uid,
							jobId: "job:last",
							ownerItemId,
						},
					],
					runtime: {
						items: [
							{
								item: {
									runtimeItemId: ownerItemId,
									definition: {
										itemUid: "producer:finite",
									},
								},
								remainingUnits: 0,
							},
						],
						jobs: [
							{
								jobId: "job:last",
								remainingMs: 100,
							},
						],
						queue: requestIds.map((requestId) => ({
							requestId,
							owner: {
								runtimeItemId: ownerItemId,
							},
						})),
					},
				},
				relatedItems: [
					{
						runtimeItemId: ownerItemId,
						definition: {
							itemUid: "producer:finite",
						},
					},
				],
			},
		});
		expect(writeIncident).toHaveBeenCalledWith(
			expect.objectContaining({
				gameJson: expect.any(String),
				text: expect.objectContaining({
					incident: expect.stringContaining("# Serakki game incident"),
					failure: expect.stringContaining("config-uid producer:finite"),
					runtimeState: expect.stringContaining("config-uid producer:finite"),
				}),
			}),
		);
		const incident = writeIncident.mock.calls[0]?.[0];
		if (incident === undefined) throw new Error("Expected a failed-session incident.");
		const captured = GameIncidentSnapshotSchema.parse(JSON.parse(incident.gameJson));
		expect(captured.config).toEqual(config);
		expect(captured.version).toBe("1.0");
		expect(captured.serakki).toBe(SerakkiAppVersion);
		expect(incident.text.runtimeState).not.toContain("Revision:");
		const saved = Effect.runSync(decodeSerakkiSaveFx(incident.saveBytes));
		expect(saved).toMatchObject({
			version: "1.0",
			state: {
				items: [
					expect.objectContaining({
						id: ownerItemId,
						remainingUnits: 0,
					}),
				],
			},
		});
		expect(incident.text.history.match(/^## Sequence /gm)).toHaveLength(32);
		expect(incident.text.history).toContain("## Sequence 326");
		expect(incident.text.history).toContain("## Sequence 357");

		diagnostics.close("discarded");
	});
});
