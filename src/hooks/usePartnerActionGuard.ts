import { useSyncExternalStore, type MouseEvent } from "react";

let partnerFormOpened = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return partnerFormOpened;
}

function getServerSnapshot() {
  return false;
}

export function usePartnerActionGuard() {
  const isBlocked = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (partnerFormOpened) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    partnerFormOpened = true;
    listeners.forEach((listener) => listener());
  }

  return { isBlocked, handleClick };
}
