import { useEffect } from "react";
import { mobileMediaQuery } from "~web/site-shell/constant/mobileMediaQuery";

const mobileSectionAnchors: Readonly<Record<string, string | undefined>> = {
	game: "mobile-game",
	studio: "mobile-studio",
	serakki: "mobile-serakki",
};

export namespace useHomeFragmentNavigation {
	export interface Props {
		readonly hash: string;
	}
}

/** Mobile fragments map to that composition's native section nodes. */
export function useHomeFragmentNavigation({ hash }: useHomeFragmentNavigation.Props) {
	useEffect(() => {
		// Public fragments retain desktop's native IDs; mobile owns separate section nodes.
		if (!window.matchMedia(mobileMediaQuery).matches) return;
		const target = mobileSectionAnchors[hash];
		if (target !== undefined) document.getElementById(target)?.scrollIntoView();
	}, [
		hash,
	]);
}
