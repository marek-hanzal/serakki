import { useTranslator } from "~/translation/ui/useTranslator";
import * as AtomRef from "effect/reactivity/AtomRef";
import { useCallback, useState, useSyncExternalStore } from "react";
import { EditorMcpConfigurationSchema } from "~/authoring-mcp/schema/EditorMcpConfigurationSchema";
import type { EditorMcpOverviewSchema } from "~/authoring-mcp/schema/EditorMcpOverviewSchema";

interface NgrokDraft {
	readonly authtoken: string;
	readonly domain?: string;
}

const emptyDraft: NgrokDraft = {
	authtoken: "",
};

export namespace useEditorMcpSettingsController {
	export interface Props {
		readonly canConfigureFn: () => boolean;
		readonly onConfigureFn: (
			configuration: EditorMcpConfigurationSchema.Type,
			onConfiguredFn: () => void,
		) => void;
		readonly overview?: EditorMcpOverviewSchema.Type;
	}

	export interface Output {
		readonly authtoken: string;
		readonly clearErrorFn: () => void;
		readonly error?: string;
		readonly ngrokDomain: string;
		readonly saveNgrokFn: () => void;
		readonly setAuthtokenFn: (value: string) => void;
		readonly setNgrokDomainFn: (value: string) => void;
	}
}

/** Owns unsaved MCP configuration drafts and their local validation. */
export const useEditorMcpSettingsController = ({
	canConfigureFn,
	onConfigureFn,
	overview,
}: useEditorMcpSettingsController.Props): useEditorMcpSettingsController.Output => {
	const translator = useTranslator();
	// One draft identity admits saves and prevents old success from erasing subsequent edits.
	const [owner] = useState(() => AtomRef.make(emptyDraft));
	const readDraftFn = useCallback(
		() => owner.value,
		[
			owner,
		],
	);
	const subscribeFn = useCallback(
		(notifyFn: () => void) => owner.subscribe(notifyFn),
		[
			owner,
		],
	);
	const draft = useSyncExternalStore(subscribeFn, readDraftFn, readDraftFn);
	const [error, setErrorFn] = useState<string>();
	const ngrokDomain = draft.domain ?? overview?.ngrokDomain ?? "";

	return {
		authtoken: draft.authtoken,
		clearErrorFn: () => setErrorFn(undefined),
		error,
		ngrokDomain,
		saveNgrokFn: () => {
			if (!canConfigureFn() || owner.value !== draft) return;
			if (draft.authtoken.trim() === "") {
				setErrorFn(translator.textFn("Paste an ngrok authtoken first."));
				return;
			}
			if (ngrokDomain.trim() === "") {
				setErrorFn(translator.textFn("Enter the assigned ngrok domain first."));
				return;
			}
			const ngrok = EditorMcpConfigurationSchema.safeParse({
				type: "ngrok",
				authtoken: draft.authtoken,
				domain: ngrokDomain,
			});
			if (!ngrok.success) {
				setErrorFn(
					translator.textFn("Enter the ngrok hostname without https:// or a path."),
				);
				return;
			}
			onConfigureFn(ngrok.data, () => {
				if (canConfigureFn() && owner.value === draft) owner.set(emptyDraft);
			});
		},
		setAuthtokenFn: (authtoken) => {
			if (canConfigureFn())
				owner.set({
					...owner.value,
					authtoken,
				});
		},
		setNgrokDomainFn: (value) => {
			if (!canConfigureFn()) return;
			setErrorFn(undefined);
			owner.set({
				...owner.value,
				domain: value,
			});
		},
	};
};
