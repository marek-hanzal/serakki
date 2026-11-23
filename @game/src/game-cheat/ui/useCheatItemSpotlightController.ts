// long-file: 284 lines; one Spotlight controller whose catalog, phase, hotkey, preemption and spawn command bind one surface.
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { useHotkey } from "@tanstack/react-hotkeys";
import { RegistryContext, useAtom } from "@effect/atom-react";
import * as AtomRef from "effect/reactivity/AtomRef";
import { use, useCallback, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { match, P } from "ts-pattern";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import { CheatAvailabilityAtom } from "~/settings/atom/CheatAvailabilityAtom";
import { CheatItemSpawnCommandAtom } from "~/game-cheat/atom/CheatItemSpawnCommandAtom";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { ArtworkMaterialNotFoundError } from "~/artwork-material/error/ArtworkMaterialNotFoundError";
import { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";

const errorMessageFn = (error: unknown) =>
	match(error)
		.with(
			{
				_tag: "PlacementUnavailableError",
				reason: PlacementUnavailableError.Reason.BoardFull,
			},
			() => "The Board is full. Free a cell and try again.",
		)
		.with(P.instanceOf(Error), (current) => current.message)
		.otherwise(String);

export namespace useCheatItemSpotlightController {
	export interface Item {
		readonly itemUid: IdSchema.Type;
		readonly sourceUrl: MediaUrl;
		readonly title: string;
	}

	export interface Props {
		readonly alwaysAvailable?: boolean;
		readonly game: GameEngine;
		readonly onBeforeOpenFn?: () => void;
		readonly readSpawnOriginFn?: () => BoardLocationSchema.Type | null;
	}

	export interface Output {
		readonly closeFn: () => void;
		readonly items: ReadonlyArray<Item>;
		readonly open: boolean;
		readonly resetSpawnStatusFn: () => void;
		readonly selectItemFn: (itemUid: IdSchema.Type) => void;
		readonly spawnStatus: "error" | "idle" | "pending" | "success";
		readonly spawnStatusMessage: string;
	}
}

export const useCheatItemSpotlightController = ({
	alwaysAvailable = false,
	game,
	onBeforeOpenFn,
	readSpawnOriginFn,
}: useCheatItemSpotlightController.Props): useCheatItemSpotlightController.Output => {
	const { translate } = useGameTranslation();
	const registry = use(RegistryContext);
	const { isInteractionBlockedFn: isMenuBlockedFn, subscribeFn: subscribeMenuFn } =
		useGameMenuControl();
	const {
		readPhaseFn: readDetailPhaseFn,
		subscribeFn: subscribeDetailFn,
		isCurrentFn: isDetailCurrentFn,
	} = useItemDetailControl();
	// The immutable Board-spawnable catalog, ordered by title and then UID.
	const items = useMemo(
		() =>
			Array.from(game.config.itemById.values(), (item) => {
				const material = readArtworkMaterialFn({
					materials: game.config.materials,
					uid: item.artwork.materialUid,
				});
				if (material === undefined)
					throw new ArtworkMaterialNotFoundError({
						materialUid: item.artwork.materialUid,
					});
				return {
					itemUid: item.uid,
					sourceUrl: game.getResourceUrlFn(material.artworkUid),
					title: item.title,
				};
			}).sort(
				(first, second) =>
					first.title.localeCompare(second.title) || first.itemUid - second.itemUid,
			),
		[
			game,
		],
	);
	// Metadata wrappers retain this session and its spawn Atom. Only an actual replacement retires
	// its draft and callbacks; an accepted Worker spawn keeps its own settlement.
	const owner = useMemo(
		() => ({
			active: false,
			commandAtom: CheatItemSpawnCommandAtom(game),
			phase: AtomRef.make<"closed" | "closed-pending" | "open">("closed"),
		}),
		[
			game.sessionId,
		],
	);
	const [spawnState, runSpawnCommandFn] = useAtom(owner.commandAtom);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const readPhaseFn = useCallback(
		() => owner.phase.value,
		[
			owner,
		],
	);
	const subscribeFn = useCallback(
		(notifyFn: () => void) => owner.phase.subscribe(notifyFn),
		[
			owner,
		],
	);
	const phase = useSyncExternalStore(subscribeFn, readPhaseFn, readPhaseFn);
	const canUseCheatsFn = useCallback(
		() =>
			owner.active &&
			!game.presentation.isRetiredFn() &&
			(alwaysAvailable || registry.get(CheatAvailabilityAtom)),
		[
			owner,
			alwaysAvailable,
			registry,
			game,
		],
	);
	const canOpenFn = useCallback(
		() =>
			canUseCheatsFn() &&
			isDetailCurrentFn() &&
			!isMenuBlockedFn() &&
			readDetailPhaseFn() === "closed",
		[
			canUseCheatsFn,
			isDetailCurrentFn,
			isMenuBlockedFn,
			readDetailPhaseFn,
		],
	);
	const closeFn = useCallback(() => {
		if (!owner.active || owner.phase.value !== "open") return;
		// Remember one unseen completion without taking ownership of the accepted spawn.
		owner.phase.set(
			registry.get(owner.commandAtom).kind === "pending" ? "closed-pending" : "closed",
		);
	}, [
		owner,
		registry,
	]);
	const toggleFn = (event: KeyboardEvent) => {
		if (!canUseCheatsFn()) return;
		event.preventDefault();
		event.stopPropagation();
		if (owner.phase.value === "open") {
			closeFn();
			return;
		}
		if (!canOpenFn()) return;
		onBeforeOpenFn?.();
		if (!canOpenFn()) return;
		if (
			owner.phase.value !== "closed-pending" &&
			registry.get(owner.commandAtom).kind !== "pending"
		)
			runSpawnCommandFn({
				kind: "reset",
			});
		owner.phase.set("open");
	};
	const selectItemFn = useCallback(
		(itemUid: IdSchema.Type) => {
			if (owner.phase.value !== "open" || !canOpenFn()) return;
			const origin = readSpawnOriginFn?.();
			if (origin === null) return;
			runSpawnCommandFn({
				kind: "spawn",
				itemUid,
				origin,
			});
		},
		[
			owner,
			canOpenFn,
			runSpawnCommandFn,
			readSpawnOriginFn,
		],
	);
	const resetSpawnStatusFn = useCallback(() => {
		if (owner.phase.value !== "open" || !canOpenFn()) return;
		runSpawnCommandFn({
			kind: "reset",
		});
	}, [
		owner,
		canOpenFn,
		runSpawnCommandFn,
	]);
	useHotkey("Mod+P", toggleFn, {
		preventDefault: false,
		stopPropagation: false,
	});
	useLayoutEffect(() => {
		let active = true;
		const preemptFn = () => {
			if (active && !canOpenFn()) closeFn();
		};
		const unsubscribeMenuFn = subscribeMenuFn(preemptFn);
		const unsubscribeDetailFn = subscribeDetailFn(preemptFn);
		const unsubscribeAvailabilityFn = registry.subscribe(CheatAvailabilityAtom, preemptFn);
		const unsubscribeGameFn = game.subscribeStatusFn(preemptFn);
		const unsubscribePresentationFn = game.presentation.subscribeFn(preemptFn);
		preemptFn();
		return () => {
			active = false;
			unsubscribeMenuFn();
			unsubscribeDetailFn();
			unsubscribeAvailabilityFn();
			unsubscribeGameFn();
			unsubscribePresentationFn();
		};
	}, [
		registry,
		game,
		subscribeMenuFn,
		subscribeDetailFn,
		canOpenFn,
		closeFn,
	]);

	const spawnStatus = spawnState.kind;
	const spawnStatusMessage = match(spawnState)
		.with(
			{
				kind: "pending",
			},
			() => translate("Spawning…"),
		)
		.with(
			{
				kind: "error",
			},
			({ error }) => `${translate("Spawn failed:")} ${translate(errorMessageFn(error))}`,
		)
		.with(
			{
				kind: "success",
			},
			() => translate("Item spawned."),
		)
		.with(
			{
				kind: "idle",
			},
			() => translate("↑↓ select · Enter spawn · Esc close"),
		)
		.exhaustive();

	return {
		closeFn,
		items,
		open: phase === "open",
		resetSpawnStatusFn,
		selectItemFn,
		spawnStatus,
		spawnStatusMessage,
	};
};
