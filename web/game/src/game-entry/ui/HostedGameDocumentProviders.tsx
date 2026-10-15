import { RegistryContext } from "@effect/atom-react";
import type { PropsWithChildren } from "react";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import { createTranslatorFn } from "~/translation/fn/createTranslatorFn";

const translator = createTranslatorFn({
	translations: {},
});

export const HostedGameDocumentProviders = ({ children }: PropsWithChildren) => (
	<RegistryContext.Provider value={RendererAtomRegistry}>
		<TranslationContext.Provider value={translator}>{children}</TranslationContext.Provider>
	</RegistryContext.Provider>
);
