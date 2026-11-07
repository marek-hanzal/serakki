import { createGameWorkerDiagnosticsFx } from "~/game-incident/fx/createGameWorkerDiagnosticsFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { type CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Exit, Scope } from "effect";
import { expect, it } from "vitest";
import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { formatGameDiagnosticHistoryTextFn } from "~/game-incident/fn/formatGameDiagnosticHistoryTextFn";
import { readGameDiagnosticHistoryEntryFn } from "~/game-incident/fn/readGameDiagnosticHistoryEntryFn";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
it("logs every committed Job abort beyond the history cap with owner and reason", () => {
	const scope = Effect.runSync(Scope.make());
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
				type: "job:aborted",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				ownerItemId: "runtime:forge",
				itemUid: "forge",
				jobId: `job:${index}`,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:work",
				}),
				reason: "material-removed",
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
		createGameWorkerDiagnosticsFx({
			config: prepareGameConfigFn(config),
			sessionId: "removal:test",
			identity: {
				projectId: "project:test",
				projectRevision: 1,
			},
			restored: false,
			session: {
				readFn: () => Exit.die("No Tick in this diagnostics fixture"),
				getFatalErrorFn: () => null,
				getTransitionSnapshotFn: () => transition,
				subscribeTransitionsFn: (nextFn) => {
					listenerFn = nextFn;
					return () => {
						listenerFn = undefined;
					};
				},
			},
		}).pipe(Scope.provide(scope)),
	);

	expect(
		diagnostics.captureFn().records.filter((record) => record.category[1] === "removal"),
	).toHaveLength(0);
	listenerFn?.(transition);
	const audit = diagnostics
		.captureFn()
		.records.map((record) => DiagnosticRecordSchema.parse(record))
		.filter((record) => record.category[1] === "removal");
	expect(audit).toHaveLength(102);
	expect(audit[0]).toMatchObject({
		event: "job:aborted",
		sessionId: "removal:test",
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
		event: "job:aborted",
		data: {
			sequence: 7,
			ownerItemId: "runtime:forge",
			itemUid: "forge",
			jobId: "job:100",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:work",
			}),
			reason: "material-removed",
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
		"ownerItemId",
		"itemUid",
		"jobId",
		"executionUid",
		"material-removed",
	])
		expect(text).toContain(detail);
	Effect.runSync(Scope.close(scope, Exit.void));
});
