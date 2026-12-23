import { createWasmReader } from "@/lib/browser/qr-wasm-reader";

/** Sayfadan gelen: önce okuyucunun adresi, sonra tek tek kamera kareleri. */
export type QrWorkerRequest = { wasmUrl: string } | { frame: ImageBitmap };
export type QrWorkerResponse = { ready: boolean } | { text: string | null } | { failed: true };

type WorkerScope = {
  onmessage: ((event: MessageEvent<QrWorkerRequest>) => void) | null;
  postMessage(message: QrWorkerResponse): void;
};

const scope = self as unknown as WorkerScope;
let read: Awaited<ReturnType<typeof createWasmReader>> | undefined;

scope.onmessage = async ({ data }) => {
  if ("wasmUrl" in data) {
    try {
      read = await createWasmReader(data.wasmUrl, new OffscreenCanvas(1, 1));
      scope.postMessage({ ready: true });
    } catch {
      scope.postMessage({ ready: false });
    }
    return;
  }

  const { frame } = data;
  try {
    scope.postMessage({ text: await read!(frame, frame.width, frame.height) });
  } catch {
    scope.postMessage({ failed: true });
  } finally {
    frame.close();
  }
};
