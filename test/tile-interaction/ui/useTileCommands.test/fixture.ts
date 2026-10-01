import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Deferred, Effect } from "effect";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { useTileCommands } from "~/tile-interaction/ui/useTileCommands";
import { createTestGameSession } from "~test/support/createTestGameSession";

const base = (id: string) => ({
	uid: id,
	title: id,
	description: id,
	artwork: {
		scale: 0.8,
		default: [
			"hero",
		],
	},
});
export const config = GameConfigSchema.parse({
	resources: {
		hero: "tile",
	},
	meta: {
		runtime: "mini",
		id: "commands",
		title: "Commands",
		board: {
			width: 4,
			height: 1,
		},
	},
	templates: [
		{
			uid: "start",
			title: "Start",
			width: 4,
			height: 1,
			board: [],
		},
	],
	start: {
		currentSpace: 0,
		spaces: [
			{
				space: 0,
				templateUid: "start",
			},
		],
	},
	items: {
		first: {
			maxQueueSize: 1,
			lines: [],

			...base("first"),
		},
		second: {
			maxQueueSize: 1,
			lines: [],

			...base("second"),
		},
		permit: {
			maxQueueSize: 1,
			lines: [],

			...base("permit"),
		},
	},
});

export const mountCommands = async (game: Pick<PlayableGame, "runFx">) => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	let commands!: ReturnType<typeof useTileCommands>;
	const Probe = ({ game }: { readonly game: Pick<PlayableGame, "runFx"> }) => {
		commands = useTileCommands(game);
		return null;
	};
	const render = async (game: Pick<PlayableGame, "runFx">) => {
		await act(async () =>
			root.render(
				createElement(Probe, {
					game,
				}),
			),
		);
	};
	await render(game);
	return {
		getCommands: () => commands,
		render,
		close: async () => {
			await act(async () => root.unmount());
			host.remove();
		},
	};
};

export const createSessionFixture = async () => {
	const session = await createTestGameSession({
		config: prepareGameConfigFn(config),
		tickIntervalMs: 60_000,
	});
	const mounted = await mountCommands(session);
	const gate = Effect.runSync(Deferred.make<void>());
	const entered = Effect.runSync(Deferred.make<void>());
	let holding: Promise<unknown> | undefined;
	return {
		session,
		commands: mounted.getCommands(),
		hold: async () => {
			holding = session.runFn(
				modifyRuntimeFx((runtime) =>
					Deferred.succeed(entered, undefined).pipe(
						Effect.andThen(Deferred.await(gate)),
						Effect.as([
							undefined,
							runtime,
						] as const),
					),
				),
			);
			await Effect.runPromise(Deferred.await(entered));
		},
		release: () => Effect.runSync(Deferred.succeed(gate, undefined)),
		close: async () => {
			Effect.runSync(Deferred.succeed(gate, undefined));
			await holding;
			await mounted.close();
			await Effect.runPromise(session.disposeWithoutSaveFx);
		},
	};
};
