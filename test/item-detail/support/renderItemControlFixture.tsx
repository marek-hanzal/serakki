import { RegistryContext, scheduleTask } from "@effect/atom-react";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach } from "vitest";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import { GameEngineContext } from "~/game-presentation/context/GameEngineContext";
import { useGameViewSelector } from "~/game-presentation/ui/useGameViewSelector";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import { ItemDetailProjectionContext } from "~/item-detail/context/ItemDetailProjectionContext";
import { createDetailProjectionFn } from "~test/game-presentation/support/createGameWorkerClientFixture";
import { createGameEngineFixture } from "~test/game-presentation/support/createGameEngineFixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
});

export const line: GameViewSchema.DetailLine = {
	executionUid: "execution:a",
	productionUid: "production:a",
	lineUid: "line:a",
	enabled: true,
	runtimeMs: 100,
	selectedDefault: true,
	materialVisualAvailable: true,
	queueReady: true,
	playReady: false,
	controls: {
		canSelectDefault: true,
		canCancel: true,
		canClear: true,
		canRemoveLast: true,
	},
	work: {
		status: "running",
		queuedCount: 2,
		jobId: "first",
		firstQueueRequestId: "first-request",
		lastQueueRequestId: "last-request",
		remainingMs: 50,
		durationMs: 100,
	},
	inputs: [],
};
export const detail: GameViewSchema.Detail = {
	...createDetailProjectionFn("owner-definition", "owner:a"),
	defaultExecutionUid: line.executionUid,
	defaultLine: line,
	canMake: true,
	lines: [
		line,
	],
};
const readDetailFn = (view: GameWorkerClient.View) => view.view.detail ?? undefined;

/** Only delivered DTOs enter these providers. New publications may precede React's next render. */
export const renderItemControlFixture = async <Props, Output>(
	useControlFn: (props: Props) => Output,
	initialProps: Props,
) => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const root = createRoot(document.createElement("div"));
	let current = createGameEngineFixture();
	current.publishDetailFn(detail);
	let output: Output | undefined;
	const Probe = ({ props }: { readonly props: Props }) => {
		output = useControlFn(props);
		return null;
	};
	const Projection = ({ children }: { readonly children: ReactNode }) => {
		const projection = useGameViewSelector(current.game, readDetailFn);
		return (
			<ItemDetailProjectionContext value={projection}>{children}</ItemDetailProjectionContext>
		);
	};
	const renderFn = (props = initialProps) =>
		act(async () =>
			root.render(
				<RegistryContext value={registry}>
					<GameEngineContext value={current.game}>
						<ItemDetailIntentContext
							value={{
								origin: {
									kind: "detail",
									watchId: 1,
								},
								canSubmitFn: () => true,
							}}
						>
							<Projection>
								<Probe props={props} />
							</Projection>
						</ItemDetailIntentContext>
					</GameEngineContext>
				</RegistryContext>,
			),
		);
	cleanups.push(async () => {
		await act(async () => root.unmount());
		registry.dispose();
	});
	await renderFn();
	return {
		get fixture() {
			return current;
		},
		readFn: () => {
			if (output === undefined) throw new Error("Control not rendered.");
			return output;
		},
		renderFn,
		publishFn: (next: GameViewSchema.Detail | null) => current.publishDetailFn(next),
		wrapMetadataFn: () => {
			current = {
				...current,
				game: {
					...current.game,
				},
			};
		},
		replaceGameFn: () => {
			current = createGameEngineFixture();
			current.publishDetailFn(detail);
			return current;
		},
		unmountFn: () => act(async () => root.render(null)),
	};
};
