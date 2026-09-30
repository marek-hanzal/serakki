import { Command, Flag } from "effect/cli";
import { Effect } from "effect";
import { resolve } from "node:path";

import { TranslationSources } from "~/translation/constant/TranslationSources";
import { syncTranslationCatalogsFx } from "~/translation-tooling/fx/syncTranslationCatalogsFx";

namespace runTranslationsCommandFx {
	export interface Props {
		readonly repository: string;
		readonly source: string;
		readonly mode: "check" | "sync";
	}
}

const runTranslationsCommandFx = Effect.fn("runTranslationsCommandFx")(
	({ repository, source, mode }: runTranslationsCommandFx.Props) =>
		syncTranslationCatalogsFx({
			packages: [
				resolve(repository),
			],
			sourceDirectory: resolve(source),
			sources: TranslationSources,
			mode,
		}).pipe(
			Effect.catchTags({
				TranslationOutOfSyncError: ({ paths }) =>
					Effect.fail(
						new Error(`Translation catalogs are out of sync: ${paths.join(", ")}`),
					),
				TranslationSyncError: ({ cause, message }) =>
					Effect.fail(
						new Error(message, {
							cause,
						}),
					),
			}),
		),
);

const TranslationCheckCommand = Command.make(
	"check",
	{
		repository: Flag.Directory("repository"),
		source: Flag.Directory("source"),
	},
	({ repository, source }) =>
		runTranslationsCommandFx({
			repository,
			source,
			mode: "check",
		}),
).pipe(Command.withDescription("Check translation catalogs without changing files."));

const TranslationSyncCommand = Command.make(
	"sync",
	{
		repository: Flag.Directory("repository"),
		source: Flag.Directory("source"),
	},
	({ repository, source }) =>
		runTranslationsCommandFx({
			repository,
			source,
			mode: "sync",
		}),
).pipe(Command.withDescription("Synchronize translation catalogs and remove dead static keys."));

export const TranslationsCommand = Command.make("translations").pipe(
	Command.withSubcommands([
		TranslationCheckCommand,
		TranslationSyncCommand,
	]),
	Command.withDescription("Repository translation maintenance."),
);
