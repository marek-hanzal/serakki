import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createElectronApplicationDiagnosticsFx } from "~/application-diagnostics/fx/createElectronApplicationDiagnosticsFx";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import {
	type DiagnosticRecord,
	DiagnosticRecordSchema,
} from "~electron/contract/diagnostics/DiagnosticRecord";
import { applyBoardTemplateFx } from "~/board-template/fx/applyBoardTemplateFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { installGameDiagnosticsFx } from "~/game-incident/fx/installGameDiagnosticsFx";
import { GameDiagnosticRuntimeCommittedDataSchema } from "~/game-incident/schema/GameDiagnosticLogRecordSchema";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { startFx } from "~/game-start/fx/startFx";
import { startTestConfig } from "~test/game-start/support/startTestConfig";

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const createDiagnosticSessionFn = async (
	itemCount: number,
	writeFn: (record: DiagnosticRecord) => Promise<void>,
) => {
	vi.stubGlobal("window", {
		serakki: {
			diagnostics: {
				writeFn,
			},
		},
	});
	const config = prepareGameConfigFn(
		GameConfigSchema.parse({
			...startTestConfig,
			templates: [
				{
					uid: "start",
					title: "Start",
					width: 10,
					height: 10,
					board: Array.from(
						{
							length: itemCount,
						},
						(_, index) => ({
							itemUid: "tree",
							x: index % 10,
							y: Math.floor(index / 10),
						}),
					),
				},
			],
		}),
	);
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
			projectId: "project:test",
			projectRevision: 1,
			restored: false,
			runRendererEffectFn: (effect) => Effect.runSync(effect),
		}).pipe(
			Effect.provideService(
				ApplicationDiagnostics,
				Effect.runSync(
					createElectronApplicationDiagnosticsFx(() =>
						typeof window === "undefined" ? undefined : window.serakki?.diagnostics,
					),
				),
			),
		),
	);
	return {
		session,
		diagnostics,
	};
};

it.each([
	1,
	99,
	100,
])("accepts the diagnostic record for a real %i-item board reset", async (itemCount) => {
	const accepted: DiagnosticRecord[] = [];
	const rejected: DiagnosticRecord[] = [];
	const { session, diagnostics } = await createDiagnosticSessionFn(itemCount, (record) => {
		const parsed = DiagnosticRecordSchema.safeParse(record);
		if (!parsed.success) {
			rejected.push(record);
			return Promise.reject(parsed.error);
		}
		accepted.push(parsed.data);
		return Promise.resolve();
	});
	try {
		await session.runFn(startFx());
		await session.runFn(
			applyBoardTemplateFx({
				templateUid: "start",
			}),
		);
		const transition = session.getTransitionSnapshotFn();
		expect(transition.events).toHaveLength(itemCount + 1);
		expect(transition.runtime.items).toHaveLength(itemCount);
		expect(session.getFatalErrorFn()).toBeNull();
		await vi.waitFor(() => {
			expect(
				[
					...accepted,
					...rejected,
				].some(
					(record) =>
						record.event === "runtime-committed" &&
						record.data?.sequence === transition.sequence,
				),
			).toBe(true);
		});
		expect(rejected).toEqual([]);
		const record = accepted.find(
			(record) =>
				record.event === "runtime-committed" &&
				record.data?.sequence === transition.sequence,
		);
		expect(record).toBeDefined();
		const data = GameDiagnosticRuntimeCommittedDataSchema.parse(record?.data);
		expect(data.eventCount).toBe(transition.events.length);
		expect(data.eventTypes).toEqual(transition.events.slice(0, 100).map((event) => event.type));
		expect(data.eventTypesTruncated).toBe(transition.events.length > 100);
		expect(accepted).toContainEqual(
			expect.objectContaining({
				event: "runtime-committed",
				data: expect.objectContaining({
					eventCount: 0,
					eventTypes: [],
					eventTypesTruncated: false,
				}),
			}),
		);
		expect(session.getFatalErrorFn()).toBeNull();
	} finally {
		diagnostics.close("discarded");
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
});

it.each([
	"throw",
	"reject",
])(
	"keeps real session commands running when the diagnostic sink fails with %s",
	async (failureMode) => {
		vi.spyOn(console, "warn").mockImplementation(() => undefined);
		let failing = true;
		let failures = 0;
		const accepted: DiagnosticRecord[] = [];
		const { session, diagnostics } = await createDiagnosticSessionFn(1, (record) => {
			if (failing) {
				failures += 1;
				const cause = new Error("Diagnostic sink unavailable");
				if (failureMode === "throw") throw cause;
				return Promise.reject(cause);
			}
			accepted.push(DiagnosticRecordSchema.parse(record));
			return Promise.resolve();
		});
		try {
			await session.runFn(startFx());
			await session.runFn(
				applyBoardTemplateFx({
					templateUid: "start",
				}),
			);
			const failedSequence = session.getTransitionSnapshotFn().sequence;
			expect(failures).toBeGreaterThan(0);
			expect(session.getSnapshotFn().items).toHaveLength(1);
			expect(session.getFatalErrorFn()).toBeNull();
			failing = false;
			await session.runFn(
				applyBoardTemplateFx({
					templateUid: "start",
				}),
			);
			const recoveredSequence = session.getTransitionSnapshotFn().sequence;
			expect(recoveredSequence).toBe(failedSequence + 1);
			await vi.waitFor(() => {
				expect(accepted).toContainEqual(
					expect.objectContaining({
						event: "runtime-committed",
						data: expect.objectContaining({
							sequence: recoveredSequence,
						}),
					}),
				);
			});
			expect(session.getSnapshotFn().items).toHaveLength(1);
			expect(session.getFatalErrorFn()).toBeNull();
		} finally {
			diagnostics.close("discarded");
			await Effect.runPromise(session.disposeWithoutSaveFx);
		}
	},
);
