import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { match } from "ts-pattern";
import { CliError, Command, Flag } from "effect/cli";
import { Clock, Console, Effect, FileSystem, Option } from "effect";

import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import { readGameIncidentFx } from "~cli/game-incident/fx/readGameIncidentFx";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { GameIncidentSnapshotSchema } from "~/game-incident/schema/GameIncidentSnapshotSchema";
import { admitSerakkiVersionFx } from "~/application-version/fx/admitSerakkiVersionFx";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { formatGameReplayTextFn } from "~cli/game-incident/fn/formatGameReplayTextFn";
import { readEngineDiagnosticRuntimeFn } from "~/game-incident/fn/readEngineDiagnosticRuntimeFn";
import { readEngineDiagnosticFailureFn } from "~/game-incident/fn/readEngineDiagnosticFailureFn";
import type { GameReplayReport } from "~cli/game-incident/type/GameReplayReport";
import { createEngineWorkerExecutionFx } from "~/engine-worker/fx/createEngineWorkerExecutionFx";
import { EngineImage } from "~/engine-worker/service/EngineImage";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import { readMajorFn as readGameVersionMajorFn } from "~/game-version/fn/readMajorFn";

type ReplayPaths =
	| {
			readonly game: string;
			readonly save: string;
			readonly incident?: never;
	  }
	| {
			readonly incident: string;
			readonly game?: never;
			readonly save?: never;
	  };

const toReplayUserErrorFn = (cause: unknown) =>
	new CliError.UserError({
		cause,
		userMessage: cause instanceof Error ? cause.message : "The replay command failed.",
	});

const resolveReplayPathsFn = ({
	game,
	incident,
	save,
}: {
	readonly game: Option.Option<string>;
	readonly incident: Option.Option<string>;
	readonly save: Option.Option<string>;
}): ReplayPaths | Error => {
	return match({
		incident,
		game,
		save,
	})
		.with(
			{
				incident: {
					_tag: "Some",
				},
				game: {
					_tag: "None",
				},
				save: {
					_tag: "None",
				},
			},
			({ incident }) => ({
				incident: incident.value,
			}),
		)
		.with(
			{
				incident: {
					_tag: "None",
				},
				game: {
					_tag: "Some",
				},
				save: {
					_tag: "Some",
				},
			},
			({ game, save }) => ({
				game: game.value,
				save: save.value,
			}),
		)
		.otherwise(
			() =>
				new Error(
					"Use either --incident <directory> or both --game <directory> and --save <file>.",
				),
		);
};

const waitForFatalFx = (
	execution: GameWorkerExecution,
	timeoutMs: number,
	observeFn: (snapshot: GameWorkerExecution.Snapshot) => void,
) =>
	Effect.suspend(() => {
		let unsubscribeFn: (() => void) | undefined;
		return Effect.callback<"fatal">((resumeFn) => {
			unsubscribeFn = execution.subscribeFn(() => {
				const snapshot = execution.readSnapshotFn();
				observeFn(snapshot);
				if (snapshot.fatal !== null) resumeFn(Effect.succeed("fatal"));
			});
		}).pipe(
			Effect.timeoutOrElse({
				duration: timeoutMs,
				orElse: () => Effect.succeed<"timeout">("timeout"),
			}),
			Effect.ensuring(Effect.sync(() => unsubscribeFn?.())),
		);
	});

const runReplayFx = Effect.fn("runReplayFx")(function* ({
	game: gameOption,
	incident,
	save: saveOption,
	timeoutMs,
	untilFatal,
}: {
	readonly game: Option.Option<string>;
	readonly incident: Option.Option<string>;
	readonly save: Option.Option<string>;
	readonly timeoutMs: number;
	readonly untilFatal: boolean;
}) {
	if (!untilFatal) {
		return yield* Effect.fail(new Error("Replay requires the explicit --until-fatal mode."));
	}
	if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 300_000) {
		return yield* Effect.fail(new Error("--timeout-ms must be between 1 and 300000."));
	}
	const paths = resolveReplayPathsFn({
		game: gameOption,
		incident,
		save: saveOption,
	});
	if (paths instanceof Error) return yield* Effect.fail(paths);
	const fileSystem = yield* FileSystem.FileSystem;
	const clock = yield* Clock.Clock;
	const { snapshot, saveBytes, config } = yield* Effect.gen(function* () {
		if (paths.incident !== undefined) {
			const captured = yield* readGameIncidentFx(paths.incident).pipe(
				Effect.mapError(() => new Error("Could not read the replay game.")),
			);
			const snapshot = yield* Effect.try({
				try: () => GameIncidentSnapshotSchema.parse(JSON.parse(captured.gameJson)),
				catch: (cause) =>
					cause instanceof Error
						? cause
						: new Error("Invalid replay snapshot.", {
								cause,
							}),
			}).pipe(
				Effect.tap((value) => admitSerakkiVersionFx("Game", value.serakki)),
				Effect.mapError(() => new Error("Could not read the replay game.")),
			);
			return {
				snapshot,
				saveBytes: captured.saveBytes,
				config: prepareGameConfigFn(snapshot.config),
			};
		}
		const snapshot = yield* readGameDirectoryFx({
			input: paths.game,
		}).pipe(Effect.mapError(() => new Error("Could not read the replay game.")));
		const saveBytes = yield* fileSystem
			.readFile(paths.save)
			.pipe(Effect.mapError(() => new Error("Could not read the replay save.")));
		return {
			snapshot,
			saveBytes,
			config: prepareGameConfigFn(snapshot.config, "compiled"),
		};
	});
	const { version, contentHash } = snapshot;
	const saved = yield* decodeSerakkiSaveFx(saveBytes);
	const gameVersion = readGameVersionMajorFn(version);
	const saveVersion = readGameVersionMajorFn(saved.version);
	if (saveVersion.major !== gameVersion.major) {
		return yield* Effect.fail(
			new Error(
				`Save version ${saved.version} is incompatible with game version ${version}.`,
			),
		);
	}
	const image = yield* EngineImage;
	return yield* Effect.scoped(
		Effect.gen(function* () {
			const execution = yield* createEngineWorkerExecutionFx(image.loadFx)({
				sessionId: "cli-replay",
				open: {
					config: {
						...snapshot.config,
						spaces: config.spaces,
					},
					initial: {
						kind: "restore",
						checkpoint: saved.checkpoint,
					},
					preferences: {
						simpleMode: false,
						cheats: false,
					},
					simulation: {
						mode: "automatic",
						speedUpMultiplier: 1,
					},
					persistence: {
						kind: "none",
					},
					diagnostics: {
						packageId: config.meta.id,
						contentHash,
						gameVersion: version,
						serakkiVersion: snapshot.serakki,
					},
				},
				isSavingEnabledFn: () => false,
				writeSaveFx: () => Effect.die(new Error("Replay cannot persist a save.")),
			});
			return yield* Effect.gen(function* () {
				const initial = yield* execution.captureDiagnosticsFx;
				const initialRuntime = readEngineDiagnosticRuntimeFn({
					config,
					checkpoint: initial.checkpoint,
				});
				const startedAtMs = clock.currentTimeMillisUnsafe();
				let observedSnapshots = 0;
				let previousSequence: number | undefined;
				yield* execution.setPlaybackFx(false);
				const result = yield* waitForFatalFx(execution, timeoutMs, (snapshot) => {
					// Projection and first-fatal notifications do not represent another commit.
					if (snapshot.sequence === previousSequence) return;
					previousSequence = snapshot.sequence;
					observedSnapshots += 1;
				});
				yield* execution.quiesceFx;
				const final = yield* execution.captureDiagnosticsFx;
				const fatal = execution.readSnapshotFn().fatal;
				const capturedAtMs = clock.currentTimeMillisUnsafe();
				const report = {
					applicationVersion: SerakkiAppVersion,
					packageId: config.meta.id,
					contentHash,
					gameVersion: version,
					elapsedMs: Math.max(0, capturedAtMs - startedAtMs),
					result,
					initialSequence: initial.checkpoint.sequence,
					finalSequence: final.checkpoint.sequence,
					observedSnapshots,
					semanticTransitions: Math.max(
						0,
						final.semanticTransitions - initial.semanticTransitions,
					),
					history: final.history,
					failure: readEngineDiagnosticFailureFn({
						config,
						checkpoint: final.checkpoint,
						fatal,
						observedAt: new Date(capturedAtMs).toISOString(),
					}),
					initialRuntime,
					finalRuntime: readEngineDiagnosticRuntimeFn({
						config,
						checkpoint: final.checkpoint,
					}),
				} satisfies GameReplayReport;
				yield* Console.log(formatGameReplayTextFn(report));
			}).pipe(
				// A cleanup failure remains a defect with its complete Cause even during interruption.
				Effect.ensuring(execution.closeFx("discard").pipe(Effect.catchCause(Effect.die))),
			);
		}),
	);
});

/** Replays a game directory or captured session configuration with a save through the production C++ lifecycle without persistence. */
export const ReplayCommand = Command.make(
	"replay",
	{
		incident: Flag.optional(
			Flag.Directory("incident").pipe(
				Flag.withDescription(
					"Latest incident directory containing captured game.json and save.serasave.",
				),
			),
		),
		game: Flag.optional(
			Flag.Directory("game").pipe(Flag.withDescription("Game directory to replay.")),
		),
		save: Flag.optional(Flag.File("save").pipe(Flag.withDescription("Exact save to replay."))),
		untilFatal: Flag.Boolean("until-fatal").pipe(
			Flag.withDescription("Run until the session fails or the bounded timeout expires."),
		),
		timeoutMs: Flag.Int("timeout-ms").pipe(
			Flag.withDefault(10_000),
			Flag.withDescription("Maximum replay duration in milliseconds."),
		),
	},
	({ game, incident, save, timeoutMs, untilFatal }) =>
		runReplayFx({
			game,
			incident,
			save,
			timeoutMs,
			untilFatal,
		}).pipe(Effect.mapError(toReplayUserErrorFn)),
).pipe(
	Command.withDescription(
		"Replay a failed environment through the production game loop without reading or writing installed saves.",
	),
);
