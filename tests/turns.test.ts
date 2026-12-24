import { expect, it } from "vitest";
import { BusyError, turns } from "../src/server/turns.ts";

it("trabaja de dos en dos, por orden, y rechaza a quien no cabe en la fila", async () => {
  const { take, isFull } = turns(2, 2);
  const done: number[] = [];
  const open: (() => void)[] = [];
  const job = (n: number) => take(async () => {
    await new Promise<void>((finish) => open.push(finish));
    done.push(n);
  });
  const jobs = [job(1), job(2), job(3)];
  expect(isFull()).toBe(false);
  jobs.push(job(4));
  expect(isFull()).toBe(true);
  await expect(job(5)).rejects.toThrow(BusyError);
  for (let i = 0; i < 4; i++) {
    expect(open.length).toBeLessThanOrEqual(i + 2);
    open[i]!();
    await new Promise((next) => setImmediate(next));
  }
  await Promise.all(jobs);
  expect(done).toEqual([1, 2, 3, 4]);

  // Después de una tanda quedan los mismos lugares: ni uno más ni uno menos.
  open.length = 0;
  const again = [job(6), job(7), job(8), job(9)];
  await expect(job(10)).rejects.toThrow(BusyError);
  expect(open).toHaveLength(2);
  for (let i = 0; i < 4; i++) {
    open[i]!();
    await new Promise((next) => setImmediate(next));
  }
  await Promise.all(again);
});

it("quien deja su lugar antes de terminar hace pasar a uno solo", async () => {
  const { take } = turns(1, 5);
  let running = 0;
  let finish = () => {};
  const early = take(async (leave) => {
    leave();
    leave();
    await new Promise<void>((done) => (finish = done));
  });
  let most = 0;
  const job = () => take(async () => {
    most = Math.max(most, ++running);
    await new Promise((next) => setImmediate(next));
    running--;
  });
  await Promise.all([job(), job(), job()]);
  finish();
  await early;
  await Promise.all([job(), job()]);
  expect(most).toBe(1);
});

it("un trabajo que falla deja su lugar libre", async () => {
  const { take } = turns(1, 1);
  const jobs = [take(() => Promise.reject(new Error("x"))), take(async () => "bien")];
  await expect(jobs[0]).rejects.toThrow("x");
  expect(await jobs[1]).toBe("bien");
  expect(await take(async () => "también")).toBe("también");
});
