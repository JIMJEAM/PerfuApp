/** Next.js la llama una vez al arrancar el servidor. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { prepareVision, updateCatalog } = await import("./server/startup.ts");
    updateCatalog();
    prepareVision().catch((error: unknown) => {
      console.error("[vision] no se pudo descargar el modelo:", error instanceof Error ? error.message : error);
    });
    const { followChannels } = await import("./server/videos/channels.ts");
    followChannels();
  }
}
