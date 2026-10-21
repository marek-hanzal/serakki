import type { TestRendererApi } from "~test/support/type/TestRendererApi";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readGameDiagnosticSessionFn } from "~/game-incident/fn/readGameDiagnosticSessionFn";
import { installGameDiagnosticsFx } from "~/game-incident/fx/installGameDiagnosticsFx";
import type { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { startFx } from "~/game-start/fx/startFx";
import { startTestConfig } from "~test/game-start/support/startTestConfig";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

const createSessionFn = async () => {
	const config = prepareGameConfigFn(startTestConfig);
	const accepted: DiagnosticRecordSchema.Type[] = [];
	const rejected: DiagnosticRecordSchema.Type[] = [];
	const incidents: GameIncidentWriteSchema.Type[] = [];
	const api: TestRendererApi.Api["diagnostics"] = {
		writeFn: (record) => {
			const parsed = DiagnosticRecordSchema.safeParse(record);
			if (parsed.success) accepted.push(parsed.data);
			else rejected.push(record);
			return parsed.success ? Promise.resolve() : Promise.reject(parsed.error);
		},
		writeApplicationFn: () => Promise.resolve(),
		openDirectoryFn: () => Promise.resolve(),
		exportFn: () => Promise.resolve(false),
	};
	const session = await Effect.runPromise(
		createGameSessionFx({
			config,
			startPaused: true,
		}),
	);
	const diagnostics = Effect.runSync(
		installGameDiagnosticsFx({
			config,
			session,
			directory: {
				packageId: "budget-test",
				contentHash: "0".repeat(64),
				title: "Test",
				runtime: "mini" as const,
				version: "1.0",
				serakki: SerakkiAppVersion,
				projectRevision: 1,
				source: "bundled" as const,
			},
			incidentStorage: {
				writeFx: (incident: GameIncidentWriteSchema.Type) =>
					Effect.sync(() => {
						incidents.push(incident);
					}),
			},
			restored: false,
			runRendererEffectFn: Effect.runSync,
		}).pipe(
			Effect.provideService(
				ApplicationDiagnostics,
				Effect.runSync(createTestApplicationDiagnosticsFx(() => api)),
			),
		),
	);
	return {
		session,
		accepted,
		rejected,
		incidents,
		readFn: () =>
			readGameDiagnosticSessionFn({
				fileCount: 1,
				issues: [],
				records: accepted.map((record, index) => ({
					file: 0,
					line: index + 1,
					timestamp: "2026-10-09T00:00:00.000Z",
					event: record.event,
					sessionId: record.sessionId ?? null,
					data: record.data ?? {},
				})),
				requestedSessionId: undefined,
			}),
		closeFn: async () => {
			diagnostics.close("discarded");
			await Effect.runPromise(session.disposeWithoutSaveFx);
		},
	};
};

it.each([
	"accessor",
])("preserves the original installed fatal and incident with an unreadable %s", async (_kind) => {
	const owner = await createSessionFn();
	try {
		await owner.session.runFn(startFx());
		const failure = new Error("Original product failure");
		Object.defineProperty(failure, "ownerItemId", {
			enumerable: true,
			get: () => {
				throw new Error("Unreadable relation");
			},
		});
		owner.session.failStopFn("tick", failure);
		expect(owner.session.getFatalErrorFn()?.cause).toBe(failure);
		expect(owner.rejected).toHaveLength(0);
		expect(owner.accepted.map(({ event }) => event)).not.toContain("fatal-record-failed");
		const report = owner.readFn();
		if (report instanceof Error) throw report;
		expect(report.failure).toMatchObject({
			source: "tick",
			error: {
				cause: {
					message: "Original product failure",
				},
			},
			relatedItemsTruncated: true,
		});
		expect(owner.incidents).toHaveLength(1);
		expect(owner.incidents[0]?.text.failure).toContain("Original product failure");
	} finally {
		await owner.closeFn();
	}
});
