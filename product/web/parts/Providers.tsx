'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

interface Said {
  text: string;
  undo?: () => void;
}
const Say = createContext<(text: string, undo?: () => void) => void>(() => {});
/** A short message at the bottom, with undo when there is something to undo. */
export const useSay = () => useContext(Say);
export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: (n, e) => n < 2 && !(e as { status?: number }).status,
            refetchOnWindowFocus: true,
          },
        },
      }),
  );
  const [said, set] = useState<Said | null>(null),
    timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const say = useCallback((text: string, undo?: () => void) => {
    clearTimeout(timer.current);
    set({ text, ...(undo && { undo }) });
    timer.current = setTimeout(() => set(null), undo ? 8000 : 4000);
  }, []);
  return (
    <QueryClientProvider client={client}>
      <Say value={say}>{children}</Say>
      <div className="toast-place" role="status">
        {said && (
          <div className="toast">
            <span>{said.text}</span>
            {said.undo && (
              <button
                onClick={() => {
                  said.undo!();
                  set(null);
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </QueryClientProvider>
  );
}
