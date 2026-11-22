import { useEffect, useState } from "react";
import { match } from "ts-pattern";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";

/** One live explanation per mounted Game; replay and offscreen work never announce history. */
export const useSpaceTransitionNotice = () => {
	const { config, getViewFn, getBoardObservationRevisionFn, subscribeViewFn } = useGameEngine();
	const { translate } = useGameTranslation();
	const { translateSpaceFn } = useGamePackTranslation();
	const [message, setMessage] = useState<string | null>(null);
	useEffect(() => {
		setMessage(null);
		let active = true;
		const readNoticeFn = () => {
			const observation = getBoardObservationRevisionFn();
			const view = getViewFn();
			return observation !== null && view.viewRevision >= observation
				? (view.view.board?.navigationNotice ?? null)
				: null;
		};
		let receipt = readNoticeFn();
		let timeout: number | undefined;
		const updateFn = () => {
			if (!active) return;
			const next = readNoticeFn();
			if (next?.sequence === receipt?.sequence) return;
			receipt = next;
			window.clearTimeout(timeout);
			if (next === null) {
				setMessage(null);
				return;
			}
			const destination = config.spaces.find(
				(space) => space.uid === next.destinationSpaceUid,
			);
			const destroyed =
				next.reason === "destroyed"
					? config.spaces.find((space) => space.uid === next.destroyedSpaceUid)
					: undefined;
			const template = match(next)
				.with(
					{
						reason: "destroyed",
						home: true,
					},
					() =>
						translate(
							"Space “{space}” was destroyed. You are home in “{destination}”.",
						),
				)
				.with(
					{
						reason: "destroyed",
					},
					() =>
						translate("Space “{space}” was destroyed. You are now in “{destination}”."),
				)
				.with(
					{
						reason: "rebuilt",
					},
					() => translate("Space “{destination}” was rebuilt."),
				)
				.exhaustive();
			if (
				destination === undefined ||
				(next.reason === "destroyed" && destroyed === undefined)
			) {
				setMessage(null);
				return;
			}
			setMessage(
				template
					.replace("{space}", () =>
						destroyed === undefined
							? ""
							: translateSpaceFn(destroyed.uid, "title", destroyed.title),
					)
					.replace("{destination}", () =>
						translateSpaceFn(destination.uid, "title", destination.title),
					),
			);
			timeout = window.setTimeout(() => {
				if (active) setMessage(null);
			}, 6000);
		};
		const unsubscribeFn = subscribeViewFn(updateFn);
		updateFn();
		return () => {
			active = false;
			unsubscribeFn();
			window.clearTimeout(timeout);
		};
	}, [
		config,
		getViewFn,
		getBoardObservationRevisionFn,
		subscribeViewFn,
		translate,
		translateSpaceFn,
	]);
	return message;
};
