import { useEffect, useState } from "react";
import { match, P } from "ts-pattern";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

/** One live explanation per mounted Game; replay and offscreen work never announce history. */
export const useSpaceTransitionNotice = () => {
	const { config, subscribeTransitionsFn } = useGameEngine();
	const { translate } = useGameTranslation();
	const [message, setMessage] = useState<string | null>(null);
	useEffect(() => {
		setMessage(null);
		let active = true;
		let sequence: number | undefined;
		let timeout: number | undefined;
		const unsubscribeFn = subscribeTransitionsFn((transition) => {
			if (!active) return;
			if (sequence === undefined) {
				sequence = transition.sequence;
				return;
			}
			if (transition.sequence <= sequence) return;
			sequence = transition.sequence;
			const { runtime, previousRuntime, events } = transition;
			const navigation = events.find((event) => event.type === "current-space:changed");
			const reset =
				previousRuntime?.currentSpace === runtime.currentSpace &&
				Object.hasOwn(previousRuntime.spaceUidByInstance, runtime.currentSpace) &&
				events.some(
					(event) => event.type === "space:reset" && event.space === runtime.currentSpace,
				);
			if (navigation === undefined && !reset) return;
			window.clearTimeout(timeout);
			const destination = config.spaces.find(
				(space) => space.uid === runtime.spaceUidByInstance[runtime.currentSpace],
			);
			const destroyed = config.spaces.find(
				(space) => space.uid === navigation?.destroyedSpaceUid,
			);
			const template = match({
				destroyed,
				reset,
				home:
					runtime.currentSpace ===
					readSpaceInstanceIdFn({
						spaceUid: config.start.currentSpaceUid,
					}),
			})
				.with(
					{
						destroyed: P.not(undefined),
						home: true,
					},
					() =>
						translate(
							"Space “{space}” was destroyed. You are home in “{destination}”.",
						),
				)
				.with(
					{
						destroyed: P.not(undefined),
					},
					() =>
						translate("Space “{space}” was destroyed. You are now in “{destination}”."),
				)
				.with(
					{
						reset: true,
					},
					() => translate("Space “{destination}” was rebuilt."),
				)
				.otherwise(() => null);
			if (template === null || destination === undefined) {
				setMessage(null);
				return;
			}
			setMessage(
				template
					.replace("{space}", () => destroyed?.title ?? "")
					.replace("{destination}", () => destination.title),
			);
			timeout = window.setTimeout(() => {
				if (active) setMessage(null);
			}, 6000);
		});
		return () => {
			active = false;
			unsubscribeFn();
			window.clearTimeout(timeout);
		};
	}, [
		config,
		subscribeTransitionsFn,
		translate,
	]);
	return message;
};
