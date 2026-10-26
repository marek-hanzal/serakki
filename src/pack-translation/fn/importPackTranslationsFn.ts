import type { GameConfig } from "~/game-config/type/GameConfig";
import { PackTranslationExchangeSchema } from "~/pack-translation/schema/PackTranslationExchangeSchema";
import type { PackTranslationsSchema } from "~/pack-translation/schema/PackTranslationsSchema";
import type { PackTranslationEntrySchema } from "~/pack-translation/schema/PackTranslationEntrySchema";
import { readPackTranslationSlotKeyFn } from "~/pack-translation/fn/readPackTranslationSlotKeyFn";
import { readPackTranslationSlotsFn } from "~/pack-translation/fn/readPackTranslationSlotsFn";

export namespace importPackTranslationsFn {
	export type Result =
		| {
				readonly success: true;
				readonly translations: PackTranslationsSchema.Type;
		  }
		| {
				readonly success: false;
				readonly issues: readonly string[];
		  };
}

/** Validates the whole exchange before replacing exactly one language; no partial acceptance or chunk merge. */
export const importPackTranslationsFn = (
	config: GameConfig,
	input: unknown,
): importPackTranslationsFn.Result => {
	const parsed = PackTranslationExchangeSchema.safeParse(input);
	if (!parsed.success)
		return {
			success: false,
			issues: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
		};
	const exchange = parsed.data;
	if (exchange.projectId !== config.meta.id)
		return {
			success: false,
			issues: [
				`The translation file belongs to project ${JSON.stringify(exchange.projectId)}, not ${JSON.stringify(config.meta.id)}.`,
			],
		};
	const live = new Map(
		readPackTranslationSlotsFn(config).map((slot) => [
			readPackTranslationSlotKeyFn(slot.target, slot.value),
			slot,
		]),
	);
	const seen = new Set<string>();
	const issues: string[] = [];
	const entries: PackTranslationEntrySchema.Type[] = [];
	for (const entry of exchange.entries) {
		const key = readPackTranslationSlotKeyFn(entry.target, entry.value);
		if (seen.has(key)) issues.push(`Duplicate translation slot at ${entry.ref}.`);
		seen.add(key);
		const slot = live.get(key);
		if (slot === undefined)
			issues.push(`Unknown or removed translation target at ${entry.ref}.`);
		else if (slot.value !== entry.value)
			issues.push(
				`English source changed at ${slot.ref}; export the current language again.`,
			);
		if (entry.translation.trim().length > 0)
			entries.push({
				target: {
					...entry.target,
				},
				value: entry.value,
				translation: entry.translation,
			});
	}
	if (issues.length > 0)
		return {
			success: false,
			issues,
		};
	return {
		success: true,
		translations: {
			...structuredClone(config.translations ?? {}),
			[exchange.language]: entries,
		},
	};
};
