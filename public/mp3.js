import { lamejs } from "./vendor/lamejs/lame.min.js";

export function encodeMp3(samples, sampleRate) {
    if (!samples.length || ![44100, 48000].includes(sampleRate)) {
        throw new Error("MP3 に変換できない音声形式です。");
    }
    const encoder = new lamejs.Mp3Encoder(1, sampleRate, 128);
    const pcm = new Int16Array(1152);
    const chunks = [];
    for (let start = 0; start < samples.length; start += pcm.length) {
        const count = Math.min(pcm.length, samples.length - start);
        for (let i = 0; i < count; i++) {
            const sample = Math.max(-1, Math.min(1, samples[start + i]));
            pcm[i] = Math.round(sample * (sample < 0 ? 32768 : 32767));
        }
        chunks.push(encoder.encodeBuffer(pcm.subarray(0, count)));
    }
    chunks.push(encoder.flush());
    return new Blob(chunks, { type: "audio/mpeg" });
}
