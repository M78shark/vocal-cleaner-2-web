import { decodeFile, encodeWav } from "./audio.js";
import { presets } from "./presets.js";

const byId = id => document.getElementById(id);
const fileInput = byId("file");
const processButton = byId("process");
const player = byId("player");
const preset = byId("preset");
const amount = byId("amount");
const progress = byId("progress");
const cancel = byId("cancel");
const save = byId("save");
const saveMp3 = byId("save-mp3");
const advanced = byId("advanced");
let audio;
let output;
let mp3Output;
let sourceURL;
let outputURL;
let sourceName;
let worker;
let loading = false;
let currentPlayback;
const values = [80,1,0,-1,80,1,0,0,50,100,100,100,100,100,100,100,0,0,0,0,0,0,
    0,0,0,0,0,0,120,250,1000,4000,8000,0];
const controls = new Map();

function status(message, isError = false) {
    byId("status").textContent = message;
    byId("status").classList.toggle("error", isError);
}

function refresh() {
    fileInput.disabled = loading || !!worker;
    processButton.disabled = !audio || loading || !!worker;
    byId("original").disabled = !audio || loading || !!worker;
    byId("processed").disabled = !output || loading || !!worker;
    save.disabled = !output || loading || !!worker;
    saveMp3.disabled = !mp3Output || loading || !!worker;
    cancel.hidden = !worker;
    progress.hidden = !worker;
    preset.disabled = !!worker;
    amount.disabled = !!worker;
    advanced.querySelectorAll("input,select").forEach(control => { control.disabled = !!worker; });
}

function clearOutput() {
    if (currentPlayback === "B") {
        player.pause();
        player.removeAttribute("src");
        player.load();
        player.hidden = true;
        currentPlayback = null;
    }
    if (outputURL) URL.revokeObjectURL(outputURL);
    outputURL = null;
    output = null;
    mp3Output = null;
}

function syncControls() {
    for (const [index, control] of controls) {
        if (control.type === "checkbox") control.checked = !!values[index];
        else control.value = values[index];
        const display = control.parentElement.querySelector("output");
        if (display) display.value = values[index] + display.dataset.unit;
    }
    amount.value = values[0];
    byId("amount-value").textContent = values[0] + "%";
    byId("needle").style.transform = `rotate(${values[0] * 2.7 - 135}deg)`;
}

function addControl(parent, label, index, options) {
    const row = document.createElement("label");
    row.className = "field";
    const title = document.createElement("span");
    title.textContent = label;
    row.append(title);
    let control;
    if (typeof options?.[0] === "string") {
        control = document.createElement("select");
        options.forEach((entry, i) => control.add(new Option(entry, i)));
    } else {
        control = document.createElement("input");
        control.type = options ? "range" : "checkbox";
        if (options) {
            row.classList.add("range");
            [control.min, control.max, control.step] = options;
            const display = document.createElement("output");
            display.dataset.unit = options[3];
            row.append(" ", display);
        }
    }
    row.append(control);
    parent.append(row);
    controls.set(index, control);
    control.addEventListener("input", () => {
        values[index] = control.type === "checkbox" ? Number(control.checked) : Number(control.value);
        if (index >= 28 && index <= 32) {
            const lower = index === 28 ? 30 : values[index - 1] + 1;
            const upper = index === 32 ? 18000 : values[index + 1] - 1;
            values[index] = Math.max(lower, Math.min(upper, values[index]));
        }
        preset.value = "";
        syncControls();
    });
}

function group(name) {
    const fieldset = document.createElement("fieldset");
    const title = document.createElement("legend");
    title.textContent = name;
    fieldset.append(title);
    advanced.append(fieldset);
    return fieldset;
}

preset.add(new Option("カスタム", ""));
presets.forEach(({ name }, i) => preset.add(new Option(name, i)));
preset.addEventListener("change", () => {
    if (preset.value !== "") values.splice(0, values.length, ...presets[Number(preset.value)].values);
    syncControls();
});
amount.addEventListener("input", () => {
    values[0] = Number(amount.value);
    preset.value = "";
    syncControls();
});

const noise = group("6 BAND");
addControl(noise, "6 BAND ON", 1);
for (let i = 0; i < 6; ++i) {
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = String(i + 1).padStart(2, "0");
    summary.setAttribute("aria-label", `バンド ${i + 1}`);
    details.append(summary);
    details.className = "band";
    noise.append(details);
    addControl(details, "バイパス", 16 + i);
    addControl(details, "除去量", 10 + i, [0, 100, 1, "%"]);
    addControl(details, "ゲイン", 22 + i, [-12, 12, 0.1, " dB"]);
    if (i < 5) addControl(details, "上限周波数", 28 + i, [30, 18000, 1, " Hz"]);
}
const reverb = group("DE-REVERB");
addControl(reverb, "残響低減", 5);
addControl(reverb, "処理位置", 6, ["PRE", "POST"]);
addControl(reverb, "強さ", 7, ["Natural", "Strong"]);
addControl(reverb, "残響低減量", 8, [0, 100, 1, "%"]);
const mix = group("DRY / WET");
addControl(mix, "PARALLEL", 9, [0, 100, 1, "%"]);
const level = group("OUTPUT");
addControl(level, "ゲイン", 33, [-24, 12, 0.1, " dB"]);
addControl(level, "リミッター", 2);
addControl(level, "上限", 3, [-36, 0, 0.1, " dBFS"]);
addControl(level, "リリース", 4, [10, 500, 1, " ms"]);
syncControls();
refresh();

fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    if (!file) return;
    loading = true;
    refresh();
    status("音声を読み込んでいます…");
    try {
        const decoded = await decodeFile(file);
        if (!decoded.samples.length || !decoded.samples.every(Number.isFinite)) {
            throw new Error("再生できる音声データがありません。");
        }
        player.pause();
        player.removeAttribute("src");
        player.load();
        player.hidden = true;
        currentPlayback = null;
        clearOutput();
        if (sourceURL) URL.revokeObjectURL(sourceURL);
        sourceURL = URL.createObjectURL(file);
        sourceName = file.name.replace(/\.[^.]+$/, "");
        audio = decoded;
        byId("format").textContent = `MONO / ${(audio.sampleRate / 1000).toFixed(1)} kHz`;
        plotSpectrum(audio.samples, audio.sampleRate);
        byId("filename").textContent = file.name;
        status(decoded.channels > 1 ? "読み込み完了。処理後はモノラルになります。" : "読み込み完了。");
    } catch (error) {
        status(error.name === "EncodingError" ? "この音声は Safari で読み込めませんでした。" :
            (error.message || "音声を読み込めませんでした。"), true);
    } finally {
        fileInput.value = "";
        loading = false;
        refresh();
    }
});

function stopWorker() {
    worker?.terminate();
    worker = null;
    refresh();
}

processButton.addEventListener("click", () => {
    if (!audio || worker) return;
    player.pause();
    progress.removeAttribute("value");
    status("処理エンジンを準備しています…");
    try {
        worker = new Worker(new URL("./worker.js?v=5", import.meta.url), { type: "module" });
        worker.onmessage = ({ data }) => {
            if (data.type === "started") status("音声を処理しています…");
            if (data.type === "progress") progress.value = data.progress;
            if (data.type === "error") {
                stopWorker();
                status(data.message, true);
            }
            if (data.type === "output") {
                clearOutput();
                output = encodeWav(data.output, audio.sampleRate);
                mp3Output = data.mp3;
                plotSpectrum(audio.samples, audio.sampleRate, data.output);
                outputURL = URL.createObjectURL(output);
                stopWorker();
                status(mp3Output ? "処理完了。WAV または MP3 で保存できます。" :
                    "処理完了。MP3 に変換できなかったため、WAV で保存してください。");
            }
        };
        worker.onerror = () => {
            stopWorker();
            status("処理エンジンを開始できませんでした。", true);
        };
        worker.postMessage({ ...audio, values });
    } catch (error) {
        stopWorker();
        status(error.message, true);
    }
    refresh();
});

cancel.addEventListener("click", () => {
    stopWorker();
    status("処理を中止しました。");
});

async function preview(url, label) {
    if (!url) return;
    const position = player.currentTime || 0;
    if (currentPlayback !== label) {
        player.src = url;
        if (position > 0 && !player.ended) player.currentTime = position;
    }
    player.hidden = false;
    currentPlayback = label;
    player.setAttribute("aria-label", label === "A" ? "A 原音" : "B 処理後");
    try { await player.play(); } catch { status("再生ボタンを押して試聴してください。"); }
}
byId("original").addEventListener("click", () => preview(sourceURL, "A"));
byId("processed").addEventListener("click", () => preview(outputURL, "B"));
save.addEventListener("click", () => shareAudio(output, "wav"));
saveMp3.addEventListener("click", () => shareAudio(mp3Output, "mp3"));

async function shareAudio(blob, extension) {
    if (!blob) return;
    const filename = `${sourceName}-VC2.${extension}`;
    const file = new File([blob], filename, { type: blob.type });
    if (navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file] });
            return;
        } catch (error) {
            if (error.name === "AbortError") return;
        }
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").then(() => navigator.serviceWorker.ready)
        .then(() => { byId("offline").textContent = "この端末に処理エンジンを保存しました。"; })
        .catch(() => {});
}

// Average a few Hann-windowed excerpts so the static display reflects the file.
function plotSpectrum(input, rate = 48000, output) {
    const canvas = byId("spectrum");
    const ctx = canvas.getContext("2d");
    const { width, height } = canvas;
    const left = 40, top = 12, right = width - 12, bottom = height - 24;
    const xFor = hz => left + Math.log(hz / 20) / Math.log(1000) * (right - left);
    const yFor = db => top + (-db / 90) * (bottom - top);
    ctx.clearRect(0, 0, width, height);
    ctx.font = "14px system-ui";
    ctx.lineWidth = 1;
    ctx.strokeStyle = "#28414a";
    ctx.fillStyle = "#a2b5bf";
    for (const db of [0, -30, -60, -90]) {
        const y = yFor(db);
        ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
        ctx.fillText(String(db), 4, y + 5);
    }
    for (const hz of [20, 50, 100, 250, 500, 1000, 2000, 5000, 10000, 20000]) {
        const x = xFor(hz);
        ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
        ctx.fillText(hz < 1000 ? String(hz) : hz / 1000 + "k", x - 8, bottom + 18);
    }
    function draw(samples, color, dashed) {
        if (!samples?.length) return;
        const n = Math.min(768, samples.length);
        const weights = Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.setLineDash(dashed ? [5, 4] : []);
        ctx.beginPath();
        for (let k = 0; k <= 100; k++) {
            const hz = 20 * Math.pow(1000, k / 100);
            const step = 2 * Math.PI * hz / rate;
            let power = 0;
            for (let frame = 0; frame < 3; frame++) {
                const start = Math.floor((samples.length - n) * (frame + 1) / 4);
                let re = 0, im = 0;
                for (let i = 0; i < n; i++) {
                    const sample = samples[start + i] * weights[i];
                    re += sample * Math.cos(step * i);
                    im += sample * Math.sin(step * i);
                }
                power += re * re + im * im;
            }
            const db = Math.max(-90, Math.min(0, 10 * Math.log10(Math.max(1e-12, power * 16 / (3 * n * n)))));
            const x = xFor(hz), y = yFor(db);
            if (k === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
    }
    draw(input, "#e9d1a8", true);
    draw(output, "#49e1d6", false);
}
plotSpectrum();
