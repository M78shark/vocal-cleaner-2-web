import { loadEngine, render } from "./engine.js";

self.onmessage = async ({ data }) => {
    try {
        const engine = await loadEngine();
        self.postMessage({ type: "started" });
        const output = render(engine, data.samples, data.sampleRate, data.values,
            progress => self.postMessage({ type: "progress", progress }));
        self.postMessage({ type: "output", output }, [output.buffer]);
    } catch (error) {
        self.postMessage({ type: "error", message: error.message || "音声処理を完了できませんでした。" });
    }
};
