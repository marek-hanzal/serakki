import { EditorDisabledInputClassName } from "~/editor-control/constant/EditorDisabledInputClassName";

export const EditorInputClassName = `min-h-[var(--ak-control-min-height)] w-full rounded-lg border border-control-border bg-[var(--ak-editor-background)] px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-subtle data-[ui-invalid=true]:border-control-invalid ${EditorDisabledInputClassName}`;
