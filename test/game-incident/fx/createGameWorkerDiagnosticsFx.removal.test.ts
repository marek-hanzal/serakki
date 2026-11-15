import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { createGameWorkerDiagnosticsFx } from "~/game-incident/fx/createGameWorkerDiagnosticsFx";
import { type CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Exit, Scope } from "effect";
import { expect, it } from "vitest";
import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { formatGameDiagnosticHistoryTextFn } from "~/game-incident/fn/formatGameDiagnosticHistoryTextFn";
import { readGameDiagnosticHistoryEntryFn } from "~/game-incident/fn/readGameDiagnosticHistoryEntryFn";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";
it("logs every committed Job abort beyond the history cap with owner and reason", () => {
	const scope = Effect.runSync(Scope.make());
	const config = createJobTestConfig();
	const events: GameEventSchema.Type[] = [
		{
			type: "job:aborted",
			space: 1,
			itemUid: U.forge,
			jobId: 3,
			ownerItemId: 2,
			productionUid: U.line,
			reason: "owner-removed",
		},
		...Array.from(
			{
				length: 101,
			},
			(_, index): GameEventSchema.Type => ({
				type: "job:aborted",
				space: 1,
				ownerItemId: 2,
				itemUid: U.forge,
				jobId: 100 + index,
				productionUid: U.line,
				reason: "player-cancelled",
			}),
		),
	];
	const transition = {
		sequence: 7,
		previousRuntime: null,
		random: [
			1,
			2,
			3,
			4,
		],
		events,
		runtime: {
			cheats: {
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: 1,
			spaces: [
				{
					id: 1,
					ownerId: 0,
					creatingDef: U.home,
					activeDef: U.home,
				},
			],
			items: [],
			jobs: [],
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
				readCheckpointFx: Effect.sync(() => ({
					sequence: transition.sequence,
					identityCursor: 200,
					random: transition.random,
					state: fromRuntimeFn({
						runtime: transition.runtime,
					}),
				})),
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
		Effect.runSync(diagnostics.captureFx).records.filter(
			(record) => record.category[1] === "removal",
		),
	).toHaveLength(0);
	listenerFn?.(transition);
	const audit = Effect.runSync(diagnostics.captureFx)
		.records.map((record) => DiagnosticRecordSchema.parse(record))
		.filter((record) => record.category[1] === "removal");
	expect(audit).toHaveLength(102);
	expect(audit[0]).toMatchObject({
		event: "job:aborted",
		sessionId: "removal:test",
		data: {
			sequence: 7,
			jobId: 3,
			ownerItemId: 2,
			productionUid: U.line,
			reason: "owner-removed",
		},
	});
	expect(audit.at(-1)).toMatchObject({
		event: "job:aborted",
		data: {
			sequence: 7,
			ownerItemId: 2,
			itemUid: U.forge,
			jobId: 200,
			productionUid: U.line,
			reason: "player-cancelled",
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
		"productionUid",
		"player-cancelled",
	])
		expect(text).toContain(detail);
	Effect.runSync(Scope.close(scope, Exit.void));
});
