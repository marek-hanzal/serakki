import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { type CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Exit } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { formatGameDiagnosticHistoryTextFn } from "~/game-incident/fn/formatGameDiagnosticHistoryTextFn";
import { readGameDiagnosticHistoryEntryFn } from "~/game-incident/fn/readGameDiagnosticHistoryEntryFn";
import { installGameDiagnosticsFx } from "~/game-incident/fx/installGameDiagnosticsFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
const originalWindow = globalThis.window;
afterEach(() =>
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: originalWindow,
	}),
);

it("logs every committed removal loss beyond the history cap with owner, source, and reason", () => {
	const accepted: DiagnosticRecordSchema.Type[] = [];
	const writeFn = vi.fn<(record: DiagnosticRecordSchema.Type) => Promise<void>>((record) => {
		accepted.push(DiagnosticRecordSchema.parse(record));
		return Promise.resolve();
	});
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: {
			serakki: {
				diagnostics: {
					writeFn,
				},
			},
		},
	});
	const config = createJobTestConfig();
	const events: GameEventSchema.Type[] = [
		{
			type: "job:aborted",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			itemUid: "forge",
			jobId: "job:work",
			ownerItemId: "runtime:forge",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:work",
			}),
			reason: "owner-removed",
		},
		...Array.from(
			{
				length: 101,
			},
			(_, index): GameEventSchema.Type => ({
				type: "item:discarded",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				ownerItemId: "runtime:forge",
				itemUid: "forge",
				itemId: `runtime:material:${index}`,
				quantity: index + 1,
				source: "consumed-input",
				reason: "job-aborted",
			}),
		),
	];
	for (const event of events) GameEventSchema.parse(event);
	const transition = {
		sequence: 7,
		previousRuntime: null,
		events,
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
			items: [],
			jobs: [],
			jobQueue: [],
			defaultProductionByOwnerItemId: {},
		},
	} satisfies CommittedTransitionSchema.Type;
	let listenerFn: ((value: CommittedTransitionSchema.Type) => void) | undefined;
	const diagnostics = Effect.runSync(
		installGameDiagnosticsFx({
			config: prepareGameConfigFn(config),
			projectId: "project:test",
			projectRevision: 1,
			restored: false,
			runRendererEffectFn: (effect) => Effect.runSync(effect),
			session: {
				readFn: () => Exit.die("No Tick in this diagnostics fixture"),
				getFatalErrorFn: () => null,
				getTransitionSnapshotFn: () => transition,
				subscribeFatalErrorFn: () => () => undefined,
				subscribeTransitionsFn: (nextFn) => {
					listenerFn = nextFn;
					return () => undefined;
				},
			},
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
	expect(accepted.filter((record) => record.category[1] === "removal")).toHaveLength(0);
	listenerFn?.(transition);
	const audit = accepted.filter((record) => record.category[1] === "removal");
	expect(audit).toHaveLength(102);
	expect(audit[0]).toMatchObject({
		event: "job:aborted",
		sessionId: diagnostics.sessionId,
		data: {
			sequence: 7,
			jobId: "job:work",
			ownerItemId: "runtime:forge",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:work",
			}),
			reason: "owner-removed",
		},
	});
	expect(audit.at(-1)).toMatchObject({
		event: "item:discarded",
		data: {
			sequence: 7,
			ownerItemId: "runtime:forge",
			itemUid: "forge",
			itemId: "runtime:material:100",
			quantity: 101,
			source: "consumed-input",
			reason: "job-aborted",
		},
	});
	const entry = readGameDiagnosticHistoryEntryFn({
		config: prepareGameConfigFn(config),
		transition,
		elapsedSincePreviousMs: 100,
		observedAt: "2026-09-14T10:00:00.000Z",
	});
	expect(entry.truncated).toBe(true);
	const text = formatGameDiagnosticHistoryTextFn({
		entries: [
			entry,
		],
		retainedLimit: 32,
		totalEntries: 1,
	});
	for (const detail of [
		"job:aborted",
		"item:discarded",
		"ownerItemId",
		"itemUid",
		"quantity",
		"consumed-input",
		"job-aborted",
	])
		expect(text).toContain(detail);
	diagnostics.close("discarded");
});
