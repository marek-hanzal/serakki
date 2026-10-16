import type { TestRendererApi } from "~test/support/type/TestRendererApi";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { applyBoardTemplateFx } from "~/board-template/fx/applyBoardTemplateFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readGameDiagnosticSessionFn } from "~/game-incident/fn/readGameDiagnosticSessionFn";
import { installGameDiagnosticsFx } from "~/game-incident/fx/installGameDiagnosticsFx";
import type { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import { RuntimeInvalidError } from "~/game-runtime/error/RuntimeInvalidError";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { startFx } from "~/game-start/fx/startFx";
import { startTestConfig } from "~test/game-start/support/startTestConfig";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

afterEach(() => vi.restoreAllMocks());

const createSessionFn = async (title: string, itemUid = "tree", installed = false) => {
	const config = prepareGameConfigFn(
		GameConfigSchema.parse({
			...startTestConfig,
			items: {
				...startTestConfig.items,
				[itemUid]: {
					...startTestConfig.items.tree,
					uid: itemUid,
					title,
				},
			},
			templates: [
				{
					uid: "start",
					title: "Start",
					width: 10,
					height: 10,
					board: Array.from(
						{
							length: 100,
						},
						(_, index) => ({
							itemUid,
							x: index % 10,
							y: Math.floor(index / 10),
						}),
					),
				},
			],
		}),
	);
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
			...(installed
				? {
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
					}
				: {
						projectId: "budget-test",
						projectRevision: 1,
					}),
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
		config,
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
	"deep cause",
	"empty identity",
])("preserves the original installed fatal and incident with an unreadable %s", async (kind) => {
	const owner = await createSessionFn("Tree", "tree", true);
	try {
		await owner.session.runFn(startFx());
		const failure = new Error("Original product failure");
		if (kind === "accessor") {
			Object.defineProperty(failure, "ownerItemId", {
				enumerable: true,
				get: () => {
					throw new Error("Unreadable relation");
				},
			});
		} else if (kind === "deep cause") {
			let cause: unknown = {
				itemUid: "tree",
			};
			for (let depth = 0; depth < 15_000; depth += 1) {
				cause = new Error("Nested cause", {
					cause,
				});
			}
			failure.cause = cause;
		} else {
			Object.assign(failure, {
				itemId: "",
			});
		}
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

it.each([
	"t".repeat(300),
	'Quoted "title" \\ with\nlines '.repeat(30),
])("keeps a bounded 100-item reset readable without losing typed history fields", async (title) => {
	const owner = await createSessionFn(title);
	try {
		await owner.session.runFn(startFx());
		await owner.session.runFn(
			applyBoardTemplateFx({
				templateUid: "start",
			}),
		);
		owner.session.failStopFn("tick", new Error("Later product failure"));
		expect(owner.rejected).toHaveLength(0);
		const result = owner.readFn();
		if (result instanceof Error) throw result;
		const reset = result.history.entries.find(({ sequence }) => sequence === 2);
		expect(reset).toMatchObject({
			itemCount: 100,
			jobCount: 0,
			queueCount: 0,
			truncated: true,
		});
		expect(reset?.events.length).toBeGreaterThan(0);
		expect(reset?.events.length).toBeLessThan(100);
	} finally {
		await owner.closeFn();
	}
});

it("keeps a runtime-invariant failure inside the complete fatal record budget", async () => {
	vi.spyOn(console, "warn").mockImplementation(() => undefined);
	const owner = await createSessionFn("t".repeat(300));
	try {
		await owner.session.runFn(startFx());
		const committed = owner.session.getTransitionSnapshotFn().runtime;
		const result = Effect.runSync(
			checkRuntimeFx({
				runtime: {
					...committed,
					items: committed.items.map((item) => ({
						...item,
						remainingUnits: 1,
					})),
				},
			}).pipe(Effect.provideService(GameConfigFx, owner.config)),
		);
		expect(result.issues).toHaveLength(100);
		// The real checker supplies the failure shape; this does not reproduce an engine defect.
		owner.session.failStopFn(
			"tick",
			new RuntimeInvalidError({
				result,
			}),
		);
		expect(owner.rejected).toHaveLength(0);
		const report = owner.readFn();
		if (report instanceof Error) throw report;
		expect(report.failure).toMatchObject({
			source: "tick",
			relatedItemsTruncated: true,
		});
		expect(report.failure?.relatedItems.length).toBeGreaterThan(0);
		expect(report.failure?.relatedItems.length).toBeLessThan(100);
		for (const reference of report.failure?.relatedItems ?? []) {
			expect(committed.items.some(({ id }) => id === reference.runtimeItemId)).toBe(true);
			expect(reference.definition?.itemUid).toBe("tree");
		}
	} finally {
		await owner.closeFn();
	}
});

it("omits an oversized typed identity instead of publishing a truncated identity", async () => {
	const itemUid = "i".repeat(8_193);
	const owner = await createSessionFn("Tree", itemUid);
	try {
		await owner.session.runFn(startFx());
		owner.session.failStopFn(
			"tick",
			new Error("Item failure", {
				cause: {
					itemUid,
				},
			}),
		);
		expect(owner.rejected).toHaveLength(0);
		const report = owner.readFn();
		if (report instanceof Error) throw report;
		expect(report.failure).toMatchObject({
			relatedItems: [],
			relatedItemsTruncated: true,
		});
	} finally {
		await owner.closeFn();
	}
});
