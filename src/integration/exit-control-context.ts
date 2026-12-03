import { createContext, useContext } from 'react';

/** Provided by the outer Doctor gate so the sticky Header can show the exit button. */
export interface ExitControl { exit: () => void; disabled: boolean }
export const ExitControlContext = createContext<ExitControl | null>(null);
export const useExitControl = () => useContext(ExitControlContext);
