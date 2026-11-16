import { useEffect, useState } from "react";
import { serverNow } from "./socketStore";

/** Millisecondes restantes avant `endsAt` (heure du serveur), rafraîchi ~10 fois par seconde. */
export function useCountdown(endsAt: number): number {
  const [remaining, setRemaining] = useState(() => Math.max(0, endsAt - serverNow()));

  useEffect(() => {
    const tick = () => setRemaining(Math.max(0, endsAt - serverNow()));
    const timer = setInterval(tick, 100);
    const first = setTimeout(tick, 0);
    return () => {
      clearInterval(timer);
      clearTimeout(first);
    };
  }, [endsAt]);

  return remaining;
}
