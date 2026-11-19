import { StudioDisabledInputClassName } from "~studio/studio-control/constant/StudioDisabledInputClassName";

export const StudioInputClassName = `min-h-[var(--ak-control-min-height)] w-full rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-subtle data-[ui-invalid=true]:border-control-invalid ${StudioDisabledInputClassName}`;
