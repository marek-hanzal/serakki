import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { match } from "ts-pattern";
import { CliError, Command, Flag } from "effect/cli";
import { Clock, Console, Effect, FileSystem, Option } from "effect";

import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { readGameIncidentFx } from "~/game-incident/fx/readGameIncidentFx";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { GameIncidentSnapshotSchema } from "~/game-incident/schema/GameIncidentSnapshotSchema";
import { admitSerakkiVersionFx } from "~/application-version/fx/admitSerakkiVersionFx";
import { toDiagnosticValueResultFn } from "~/application-diagnostics/fn/toDiagnosticValueResultFn";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { GAME_DIAGNOSTIC_HISTORY_LIMIT } from "~/game-incident/constant/GAME_DIAGNOSTIC_HISTORY_LIMIT";
import { formatGameReplayTextFn } from "~/game-incident/fn/formatGameReplayTextFn";
import { readGameDiagnosticHistoryEntryFn } from "~/game-incident/fn/readGameDiagnosticHistoryEntryFn";
import { readGameDiagnosticRelatedItemsResultFn } from "~/game-incident/fn/readGameDiagnosticRelatedItemsResultFn";
import { readGameDiagnosticTransitionSignatureFn } from "~/game-incident/fn/readGameDiagnosticTransitionSignatureFn";
import { readGameDiagnosticRuntimeFn } from "~/game-incident/fn/readGameDiagnosticRuntimeFn";
import type { GameDiagnosticHistoryEntrySchema } from "~/game-incident/schema/GameDiagnosticHistoryEntrySchema";
import type { GameDiagnosticFailure } from "~/game-incident/type/GameDiagnosticFailure";
import type { GameReplayReport } from "~/game-incident/type/GameReplayReport";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import type { GameSession } from "~/game-session/type/GameSession";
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

const waitForFatalFx = (session: GameSession, timeoutMs: number) =>
	Effect.callback<"fatal">((resumeFn) => {
		const onFatalFn = () => {
			unsubscribeFn();
			resumeFn(Effect.succeed("fatal"));
		};
		const unsubscribeFn = session.subscribeFatalErrorFn(onFatalFn);
		if (session.getFatalErrorFn() !== null) onFatalFn();
		return Effect.sync(unsubscribeFn);
	}).pipe(
		Effect.timeoutOrElse({
			duration: timeoutMs,
			orElse: () => Effect.succeed<"timeout">("timeout"),
		}),
	);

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
	const session = yield* createGameSessionFx({
		config,
		checkpoint: saved.checkpoint,
	});
	return yield* Effect.gen(function* () {
		const initialTransition = session.getTransitionSnapshotFn();
		const initialRuntime = readGameDiagnosticRuntimeFn({
			config,
			runtime: initialTransition.runtime,
		});
		const startedAtMs = clock.currentTimeMillisUnsafe();
		let previousObservedAtMs: number | undefined;
		let previousSignature: string | undefined;
		let observedSnapshots = 0;
		let totalHistoryEntries = 0;
		const history: GameDiagnosticHistoryEntrySchema.Type[] = [];
		const unsubscribeTransitionsFn = session.subscribeTransitionsFn((transition) => {
			observedSnapshots += 1;
			const signature = readGameDiagnosticTransitionSignatureFn(transition);
			if (signature === previousSignature && transition.events.length === 0) return;
			previousSignature = signature;
			const observedAtMs = clock.currentTimeMillisUnsafe();
			history.push(
				readGameDiagnosticHistoryEntryFn({
					config,
					elapsedSincePreviousMs:
						previousObservedAtMs === undefined
							? null
							: Math.max(0, observedAtMs - previousObservedAtMs),
					observedAt: new Date(observedAtMs).toISOString(),
					transition,
				}),
			);
			previousObservedAtMs = observedAtMs;
			totalHistoryEntries += 1;
			if (history.length > GAME_DIAGNOSTIC_HISTORY_LIMIT) {
				history.splice(0, history.length - GAME_DIAGNOSTIC_HISTORY_LIMIT);
			}
		});
		const result = yield* waitForFatalFx(session, timeoutMs).pipe(
			Effect.ensuring(Effect.sync(unsubscribeTransitionsFn)),
		);
		const finalTransition = session.getTransitionSnapshotFn();
		const fatal = session.getFatalErrorFn();
		const capturedAtMs = clock.currentTimeMillisUnsafe();
		const error = toDiagnosticValueResultFn(fatal);
		const failure = (() => {
			if (fatal === null) return null;
			const relatedItems = readGameDiagnosticRelatedItemsResultFn({
				config,
				transition: finalTransition,
				value: fatal,
			});
			return {
				source: fatal.source,
				sequence: finalTransition.sequence,
				observedAt: new Date(capturedAtMs).toISOString(),
				error: error.value,
				errorTruncated: error.truncated,
				relatedItems: relatedItems.items,
				relatedItemsTruncated: relatedItems.truncated,
			} satisfies GameDiagnosticFailure;
		})();
		const report = {
			applicationVersion: SerakkiAppVersion,
			packageId: config.meta.id,
			contentHash,
			gameVersion: version,
			elapsedMs: Math.max(0, capturedAtMs - startedAtMs),
			result,
			initialSequence: initialTransition.sequence,
			finalSequence: finalTransition.sequence,
			observedSnapshots,
			semanticTransitions: Math.max(0, totalHistoryEntries - 1),
			history: {
				retainedLimit: GAME_DIAGNOSTIC_HISTORY_LIMIT,
				totalEntries: totalHistoryEntries,
				entries: history,
			},
			failure,
			initialRuntime,
			finalRuntime: readGameDiagnosticRuntimeFn({
				config,
				runtime: finalTransition.runtime,
			}),
		} satisfies GameReplayReport;
		yield* Console.log(formatGameReplayTextFn(report));
	}).pipe(
		// A cleanup failure is fatal; retain its whole Cause across caller interruption.
		Effect.ensuring(session.disposeWithoutSaveFx.pipe(Effect.catchCause(Effect.die))),
	);
});

/** Replays a game directory or captured session configuration with a save through the production GameSession without persistence. */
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
