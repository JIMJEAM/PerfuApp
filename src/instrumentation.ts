/** Next.js la llama una vez al arrancar el servidor. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { checkMail, checkModerators, prepareVision, startCatalog } = await import("./server/startup.ts");
    startCatalog();
    checkModerators();
    checkMail();
    void prepareVision();
    const { followChannels } = await import("./server/videos/channels.ts");
    followChannels();
  }
}
