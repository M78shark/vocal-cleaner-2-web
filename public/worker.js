import { loadEngine, render } from "./engine.js";

self.onmessage = async ({ data }) => {
    try {
        const engine = await loadEngine();
        self.postMessage({ type: "started" });
        const output = render(engine, data.samples, data.sampleRate, data.values,
            progress => self.postMessage({ type: "progress", progress }));
        let mp3;
        try {
            const { encodeMp3 } = await import("./mp3.js");
            mp3 = encodeMp3(output, data.sampleRate);
        } catch (error) {
            console.error("MP3 encoding failed", error);
        }
        self.postMessage({ type: "output", output, mp3 }, [output.buffer]);
    } catch (error) {
        self.postMessage({ type: "error", message: error.message || "音声処理を完了できませんでした。" });
    }
};
