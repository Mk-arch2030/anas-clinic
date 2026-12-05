// One place for how a control looks. A live control is filled and clearly active; a locked one is
// faded. The clinic was losing real time to live buttons that read as disabled, so the two states
// must never look alike.
export const PRIMARY = 'px-3 py-1.5 rounded-lg border border-transparent bg-[color:var(--theme-action-primary)] text-white text-sm font-semibold shadow-xs transition-colors hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed';
export const SECONDARY = 'px-3 py-1.5 rounded-lg border theme-border theme-surface-nested theme-text-primary text-sm font-medium transition-colors hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed';
