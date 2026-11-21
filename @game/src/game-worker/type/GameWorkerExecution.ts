import type { Effect, Scope } from "effect";
import type { EnginePerformancePort } from "~/game-performance/type/EnginePerformancePort";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { GameDiagnosticHistory } from "~/game-incident/type/GameDiagnosticHistory";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";

/** One selected engine owns gameplay, query and projection semantics behind finite worker values. */
export interface GameWorkerExecution {
	readonly readSnapshotFn: () => GameWorkerExecution.Snapshot;
	/** Replays current readiness, then signals canonical, projection or first-failure changes. */
	readonly subscribeFn: (listenerFn: () => void) => () => void;
	readonly executeFx: (
		operation: GameWorkerExecution.Operation,
		context: GameWorkerExecution.Context,
		onCommitFn: () => boolean,
	) => Effect.Effect<GameWorkerExecution.Result, unknown>;
	readonly setPlaybackFx: (paused: boolean) => Effect.Effect<void, unknown>;
	readonly flushSaveFx: Effect.Effect<void, unknown>;
	readonly saveManualFx: Effect.Effect<GameWorkerProtocolSchema.SaveReceipt, unknown>;
	/** Retires interaction ownership before final flush/discard and backend release. */
	readonly closeFx: (save: "flush" | "discard") => Effect.Effect<void, unknown>;
	readonly freezeFn: (source: GameWorkerExecution.FatalSource, cause: unknown) => void;
	/** Joins fatal producers/commands and retires interaction ownership before incident capture. */
	readonly quiesceFx: Effect.Effect<void, unknown>;
	/** Explicit cold evidence read; ordinary projection never captures a complete checkpoint. */
	readonly captureDiagnosticsFx: Effect.Effect<GameWorkerExecution.DiagnosticSnapshot, unknown>;
	readonly captureIncidentFx: Effect.Effect<
		GameWorkerProtocolSchema.DiagnosticCapture | null,
		unknown
	>;
	readonly setSelectionFn: (selection: GameWorkerProtocolSchema.ViewSelection) => number;
	/** Rebaselines backend facts/navigation after the common publisher loses its acknowledged base. */
	readonly resetProjectionFn: () => void;
	readonly readProjectionFx: (
		previousBoard: GameViewSchema.Board | null,
	) => Effect.Effect<GameWorkerExecution.Projection | null, unknown>;
	/** Consumes only the exact navigation/fact receipt that reached the shared frame channel. */
	readonly projectionPublishedFn: (projection: GameWorkerExecution.Projection) => void;
	readonly setInteractionTargetFn: (target: GameWorkerProtocolSchema.InteractionTarget) => void;
}

export namespace GameWorkerExecution {
	/** The first unrecoverable background failure stage of one exact session. */
	export type FatalSource = "autosave" | "presentation" | "runtime" | "tick";

	export interface DiagnosticSnapshot {
		readonly checkpoint: CheckpointSchema.Type;
		readonly history: GameDiagnosticHistory;
		readonly records: readonly DiagnosticRecordSchema.Type[];
		readonly semanticTransitions: number;
	}
	export type Operation = Exclude<
		GameWorkerProtocolSchema.Operation,
		{
			op:
				| "session.open"
				| "session.activate"
				| "session.close"
				| "session.fail"
				| "request.cancel"
				| "playback.set"
				| "view.set"
				| "save.flush"
				| "save.manual";
		}
	>;
	export type Result = Extract<
		GameWorkerProtocolSchema.Result,
		{
			op: Operation["op"];
		}
	>;
	export type Query = Extract<
		Operation,
		{
			op:
				| "board.read"
				| "studio.boardText"
				| "studio.instances"
				| "studio.productionStatus"
				| "studio.inspectState";
		}
	>;
	export type QueryResult = Extract<
		Result,
		{
			op: Query["op"];
		}
	>;
	export interface Context {
		readonly manual: boolean;
		readonly ephemeral: boolean;
	}
	export type SessionFacts = Pick<
		GameWorkerProtocolSchema.Session,
		| "worldTime"
		| "currentSpace"
		| "currentSpaceUid"
		| "currentPlaylistUid"
		| "entrySeen"
		| "cheats"
	>;
	export interface Snapshot {
		readonly sequence: number;
		/** The backend has folded every exact commit through this sequence into its view semantics. */
		readonly projectionSequence: number;
		readonly session: SessionFacts;
		readonly boardEpoch: number;
		readonly detail: {
			readonly watchId: number | null;
			readonly ownerItemId: number | null;
		};
		readonly fatal: {
			readonly source: GameWorkerExecution.FatalSource;
			readonly cause: unknown;
		} | null;
	}
	export interface Projection {
		readonly view: GameViewSchema.Type;
		readonly session: SessionFacts;
		readonly viewRevision: number;
		readonly throughSequence: number;
		readonly simulationStep: number;
		readonly reset: boolean;
		readonly liveCurrentSpaceChanged: GameWorkerProtocolSchema.Frame["liveCurrentSpaceChanged"];
	}
	export interface Props {
		readonly sessionId: string;
		readonly open: GameWorkerProtocolSchema.Open;
		readonly isSavingEnabledFn: () => boolean;
		readonly writeSaveFx: (
			save: GameWorkerProtocolSchema.HostSave,
		) => Effect.Effect<GameWorkerProtocolSchema.SaveReceipt, unknown>;
		readonly performancePort?: EnginePerformancePort;
	}
	/** Bootstrap is complete on return; failed/interrupted acquisition releases its private backend. */
	export type FactoryFx = (
		props: Props,
	) => Effect.Effect<GameWorkerExecution, unknown, Scope.Scope>;
}
