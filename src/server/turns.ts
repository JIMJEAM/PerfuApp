/** No queda sitio ni para esperar. */
export class BusyError extends Error {}

/** Reparte `seats` lugares por orden de llegada. Quien no cabe espera en una fila de hasta `line`. */
export function turns(seats: number, line: number) {
  let busy = 0;
  const waiting: (() => void)[] = [];
  const isFull = () => busy >= seats && waiting.length >= line;

  /** `leave` deja el lugar antes de terminar, para cuando lo que falta es solo esperar a otro. */
  async function take<T>(run: (leave: () => void) => Promise<T>): Promise<T> {
    if (isFull()) throw new BusyError("no queda sitio");
    if (busy < seats) busy++;
    else await new Promise<void>((go) => void waiting.push(go));
    let seated = true;
    const leave = () => {
      if (!seated) return;
      seated = false;
      // El lugar pasa directo al siguiente de la fila.
      const next = waiting.shift();
      if (next) next();
      else busy--;
    };
    try {
      return await run(leave);
    } finally {
      leave();
    }
  }
  return { take, isFull };
}
