import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";

export namespace GameWorkerClient {
	export type PauseReason = "board" | "menu" | "system" | "viewport" | "route" | "loading";
	export interface View {
		readonly publicationId: number;
		readonly viewRevision: number;
		readonly throughSequence: number;
		readonly simulationStep: number;
		readonly session: GameWorkerProtocolSchema.Session;
		readonly presentation: "continue" | "reset";
		readonly liveCurrentSpaceChanged: GameWorkerProtocolSchema.Frame["liveCurrentSpaceChanged"];
		readonly view: GameViewSchema.Type;
	}
	export interface DetailWatch {
		readonly watchId: number;
		readonly ready: Promise<GameViewSchema.Detail>;
		readonly closeFn: () => void;
	}
}

/** Host-owned projection cache and finite request port; neither execution model nor backend language leaks out. */
export interface GameWorkerClient {
	readonly sessionId: string;
	readonly contentKey: string;
	readonly limits: GameWorkerProtocolSchema.Limits;
	readonly requestFn: <Operation extends GameWorkerProtocolSchema.Operation>(
		operation: Operation,
		signal?: AbortSignal,
	) => Promise<GameWorkerProtocolSchema.Value<Operation["op"]>>;
	readonly getViewFn: () => GameWorkerClient.View;
	readonly getBoardObservationRevisionFn: () => number | null;
	readonly getStatusFn: () => GameWorkerProtocolSchema.Session;
	readonly getFatalErrorFn: () => GameWorkerErrorSchema.Type | null;
	readonly subscribeViewFn: (listenerFn: () => void) => () => void;
	readonly subscribeStatusFn: (listenerFn: () => void) => () => void;
	readonly subscribeFatalErrorFn: (listenerFn: () => void) => () => void;
	readonly observeBoardFn: () => () => void;
	readonly observeDetailFn: (
		target: GameWorkerProtocolSchema.DetailSelection,
	) => GameWorkerClient.DetailWatch;
	readonly allocateInteractionIdFn: () => number;
	readonly setInteractionTargetFn: (target: GameWorkerProtocolSchema.InteractionTarget) => void;
	readonly setPauseReasonFn: (
		reason: GameWorkerClient.PauseReason,
		paused: boolean,
		/** An exact holder prevents retiring scenes from clearing a newer scene's pause. */
		owner?: object,
	) => Promise<void>;
	readonly setSimulationModeFn: (mode: "automatic" | "manual") => Promise<void>;
	readonly waitForSequenceFn: (sequence: number) => Promise<"applied" | "retired">;
	readonly failStopFn: (source: "presentation" | "host", cause: unknown) => void;
	readonly closeFn: (save: "flush" | "discard") => Promise<void>;
}
