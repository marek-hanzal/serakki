import type { z } from "zod";
import type { CounterSchema } from "~/counter/schema/CounterSchema";
import { Uids } from "../../world/constant/Uids";
import { HasCounterProbe } from "../constant/HasCounterProbe";

/** The compiler assigns indices in authored order, so keep these probes at positions 62–66. */
export const placePresenceCountersFn = (counters: readonly z.input<typeof CounterSchema>[]) => {
	const { firstIndex, targets, gates } = HasCounterProbe;
	const authored = [
		...counters,
		...gates.map(({ counterUid, title }) => ({
			uid: counterUid,
			title,
		})),
	];
	const prefix = authored.slice(0, firstIndex);
	const padding = Array.from(
		{
			length: firstIndex - prefix.length,
		},
		(_, index) => ({
			uid: Uids.firstPresencePadding + index,
			title: `Unused Counter ${index + 1}`,
		}),
	);
	return [
		...prefix,
		...padding,
		...targets.map(({ uid, title }) => ({
			uid,
			title,
		})),
		HasCounterProbe.trailing,
		...authored.slice(firstIndex),
	];
};
