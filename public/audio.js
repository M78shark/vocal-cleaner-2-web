export const maxSeconds = 300;

export async function decodeFile(file) {
    if (file.size > 100 * 1024 * 1024) throw new Error("100 MB 以下の音声を選んでください。");
    const bytes = await file.arrayBuffer();
    const wave = readPCM(bytes);
    if (wave) return wave;
    const context = new OfflineAudioContext(1, 1, 48000);
    const audio = await context.decodeAudioData(bytes);
    if (audio.duration > maxSeconds) throw new Error("5分以内の音声を選んでください。");
    const samples = new Float32Array(audio.length);
    for (let ch = 0; ch < audio.numberOfChannels; ++ch) {
        const channel = audio.getChannelData(ch);
        for (let i = 0; i < samples.length; ++i) samples[i] += channel[i] / audio.numberOfChannels;
    }
    return { samples, sampleRate: audio.sampleRate, channels: audio.numberOfChannels };
}

function readPCM(bytes) {
    if (bytes.byteLength < 44) return null;
    const view = new DataView(bytes);
    if (view.getUint32(0) !== 0x52494646 || view.getUint32(8) !== 0x57415645) return null;
    let format, offset, length;
    for (let position = 12; position + 8 <= view.byteLength;) {
        const type = view.getUint32(position);
        const size = view.getUint32(position + 4, true);
        const begin = position + 8;
        if (begin + size > view.byteLength) return null;
        if (type === 0x666d7420 && size >= 16) {
            format = {
                code: view.getUint16(begin, true), channels: view.getUint16(begin + 2, true),
                sampleRate: view.getUint32(begin + 4, true), stride: view.getUint16(begin + 12, true),
                bits: view.getUint16(begin + 14, true)
            };
        }
        if (type === 0x64617461) { offset = begin; length = size; }
        position = begin + size + (size & 1);
    }
    if (!format || offset === undefined) return null;
    const { code, channels, sampleRate, stride, bits } = format;
    const width = bits / 8;
    if (!channels || stride !== width * channels || ![44100, 48000].includes(sampleRate) ||
        !((code === 1 && [16, 24, 32].includes(bits)) || (code === 3 && bits === 32))) return null;
    const frames = Math.floor(length / stride);
    if (frames > maxSeconds * sampleRate) throw new Error("5分以内の音声を選んでください。");
    const samples = new Float32Array(frames);
    for (let i = 0; i < frames; ++i) {
        let sum = 0;
        for (let ch = 0; ch < channels; ++ch) {
            const cursor = offset + i * stride + ch * width;
            if (code === 3) sum += view.getFloat32(cursor, true);
            else if (bits === 16) sum += view.getInt16(cursor, true) / 32768;
            else if (bits === 24) {
                sum += ((view.getUint8(cursor) << 8) | (view.getUint8(cursor + 1) << 16) |
                    (view.getUint8(cursor + 2) << 24)) / 2147483648;
            } else sum += view.getInt32(cursor, true) / 2147483648;
        }
        samples[i] = sum / channels;
    }
    return { samples, sampleRate, channels };
}

export function encodeWav(samples, rate) {
    const bytes = new ArrayBuffer(44 + samples.length * 3 + (samples.length % 2));
    const view = new DataView(bytes);
    view.setUint32(0, 0x52494646);
    view.setUint32(4, bytes.byteLength - 8, true);
    view.setUint32(8, 0x57415645);
    view.setUint32(12, 0x666d7420);
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 3, true);
    view.setUint16(32, 3, true);
    view.setUint16(34, 24, true);
    view.setUint32(36, 0x64617461);
    view.setUint32(40, samples.length * 3, true);
    for (let i = 0; i < samples.length; ++i) {
        const pcm = Math.max(-8388608, Math.min(8388607, Math.round(samples[i] * 8388608)));
        const offset = 44 + i * 3;
        view.setUint8(offset, pcm);
        view.setUint8(offset + 1, pcm >> 8);
        view.setUint8(offset + 2, pcm >> 16);
    }
    return new Blob([bytes], { type: "audio/wav" });
}
