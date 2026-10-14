import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import type { ItemDetailState } from "~/item-detail-frame/type/ItemDetailControl";
import { useItemDetailMusic } from "~/item-detail-frame/ui/useItemDetailMusic";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { testGameRuntime } from "~test/support/testGameRuntime";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("replaces detail requests directly and releases them for missing music, vanished targets, close and disposal", async () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const session = await createTestGameSession({
		config: prepareGameConfigFn(testGameDirectoryConfig),
		tickIntervalMs: 60_000,
	});
	const runtime = {
		...testGameRuntime,
		items: [
			{
				id: "runtime:first",
				item: ItemSchema.parse({
					uid: "definition:first",
					title: "First",
					music: "track:b",
					artwork: {
						scale: 1,
						default: [
							"artwork:first",
						],
					},
				}),
				location: {
					scope: "board" as const,
					space: 0,
					position: {
						x: 0,
						y: 0,
					},
				},
				revision: "revision:first",
			},
		],
	};
	const transition = Atom.make<CommittedTransitionSchema.Type>({
		sequence: 0,
		previousRuntime: null,
		runtime,
		events: [],
	});
	const base = Effect.runSync(
		createGameEngineResourceFx({
			...session,
			config: prepareGameConfigFn(testGameDirectoryConfig),
			resources: [],
			getResourceUrlFn: (id: string) => id,
		}),
	).game;
	const definition = ItemSchema.parse({
		uid: "definition:second",
		title: "Second",
		music: "track:c",
		artwork: {
			scale: 1,
			default: [
				"artwork:second",
			],
		},
	});
	const game = {
		...base,
		committedTransitionAtom: transition,
		config: prepareGameConfigFn({
			...testGameDirectoryConfig,
			items: {
				...testGameDirectoryConfig.items,
				"definition:second": definition,
				"definition:same": {
					...definition,
					uid: "definition:same",
				},
				"definition:silent": {
					...definition,
					uid: "definition:silent",
					music: undefined,
				},
			},
		}),
	};
	const requestDetailMusicFn = vi.fn();
	const control = {
		requestDetailMusicFn,
		playSfxEventFn: vi.fn(),
	};
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const Probe = ({ state }: { readonly state: ItemDetailState }) => {
		useItemDetailMusic(game, state);
		return null;
	};
	const renderFn = async (state: ItemDetailState) =>
		act(async () => {
			root.render(
				<RegistryContext.Provider value={registry}>
					<GameAudioContext.Provider value={control}>
						<Probe state={state} />
					</GameAudioContext.Provider>
				</RegistryContext.Provider>,
			);
		});
	const openFn = (kind: "runtime" | "definition", itemId: string): ItemDetailState => ({
		phase: "open",
		generation: 1,
		target:
			kind === "runtime"
				? {
						kind,
						itemId,
						origin: null,
					}
				: {
						kind,
						itemUid: itemId,
						origin: null,
					},
	});
	try {
		await renderFn(openFn("runtime", "runtime:first"));
		await renderFn(openFn("definition", "definition:second"));
		await renderFn(openFn("definition", "definition:same"));
		expect(requestDetailMusicFn.mock.calls).toEqual([
			[
				"track:b",
			],
			[
				"track:c",
			],
		]);

		await renderFn(openFn("definition", "definition:silent"));
		expect(requestDetailMusicFn).toHaveBeenLastCalledWith(undefined);
		await renderFn(openFn("runtime", "runtime:first"));
		await act(async () => {
			registry.set(transition, {
				sequence: 1,
				previousRuntime: runtime,
				runtime: {
					...runtime,
					items: [],
				},
				events: [],
			});
		});
		expect(requestDetailMusicFn).toHaveBeenLastCalledWith(undefined);

		await renderFn(openFn("definition", "definition:second"));
		await renderFn({
			phase: "exiting",
			generation: 1,
			restoreFocus: true,
			exitDelayMs: 0,
			target: {
				kind: "definition",
				itemUid: "definition:second",
				origin: null,
			},
		});
		expect(requestDetailMusicFn).toHaveBeenLastCalledWith(undefined);
		await renderFn(openFn("definition", "definition:second"));
	} finally {
		await act(async () => root.unmount());
		registry.dispose();
		await Effect.runPromise(session.disposeWithoutSaveFx);
		container.remove();
	}
	expect(requestDetailMusicFn).toHaveBeenLastCalledWith(undefined);
});
