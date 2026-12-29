import { WASI, File, OpenFile, ConsoleStdout, PreopenDirectory } from "./vendor/dist/index.js";

const engineFiles = ["vc2.wasm", "weights.bin", "DeepFilterNet3_onnx.tar.gz"];

export async function loadEngine() {
    const assets = await Promise.all(engineFiles.map(async name => {
        const response = await fetch(new URL(`./engine/${name}`, import.meta.url));
        if (!response.ok) throw new Error(`処理エンジンを取得できませんでした（${name}）。`);
        return response.arrayBuffer();
    }));
    return createEngine(...assets);
}

export async function createEngine(binary, weights, model) {
    const files = [
        new OpenFile(new File(new Uint8Array())), ConsoleStdout.lineBuffered(() => {}),
        ConsoleStdout.lineBuffered(text => console.error(text)),
        new PreopenDirectory("/", [
            ["weights.bin", new File(new Uint8Array(weights), { readonly: true })],
            ["model.tar.gz", new File(new Uint8Array(model), { readonly: true })]
        ])
    ];
    const wasi = new WASI([], [], files);
    const { instance } = await WebAssembly.instantiate(binary, { wasi_snapshot_preview1: wasi.wasiImport });
    wasi.initialize(instance);
    return instance.exports;
}

export function render(engine, samples, sampleRate, values, onProgress = () => {}) {
    if (![44100, 48000].includes(sampleRate) || !samples.length || values.length !== 34 ||
        !values.every(Number.isFinite)) throw new Error("処理に必要な音声または設定が無効です。");
    values.forEach((value, index) => engine.vc2_set(index, value));
    const latency = engine.vc2_start(sampleRate);
    if (!latency) throw new Error("処理エンジンを初期化できませんでした。");
    try {
        const block = 2048;
        const inputAddress = engine.vc2_input();
        const outputAddress = engine.vc2_output();
        const output = new Float32Array(samples.length);
        const total = samples.length + latency;
        let lastProgress = 0;
        for (let position = 0; position < total; position += block) {
            const count = Math.min(block, total - position);
            const input = new Float32Array(engine.memory.buffer, inputAddress, count);
            input.fill(0);
            input.set(samples.subarray(position, position + count));
            if (!engine.vc2_run(count)) throw new Error("音声処理を完了できませんでした。");
            const skip = Math.max(0, latency - position);
            if (skip < count) {
                const result = new Float32Array(engine.memory.buffer, outputAddress + 4 * skip, count - skip);
                if (!result.every(Number.isFinite)) throw new Error("無効な音声出力が検出されました。");
                output.set(result, position + skip - latency);
            }
            const progress = (position + count) / total;
            if (progress - lastProgress >= 0.02 || progress === 1) {
                onProgress(progress);
                lastProgress = progress;
            }
        }
        return output;
    } finally {
        engine.vc2_end();
    }
}
