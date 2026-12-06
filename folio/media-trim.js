import { MAX_BYTES } from "./client.js";

export async function trimAudio(blob, start, end) {
  const context = new AudioContext();
  try {
    const audio = await context.decodeAudioData(await blob.arrayBuffer());
    if (!Number.isFinite(audio.duration) || start < 0 || end <= start || end > audio.duration + .001) {
      throw new Error("Choose a valid start and end within the audio duration.");
    }
    const first = Math.floor(start * audio.sampleRate);
    const last = Math.min(audio.length, Math.ceil(end * audio.sampleRate));
    const frames = last - first;
    const size = 44 + frames * audio.numberOfChannels * 2;
    if (size > MAX_BYTES) throw new Error("The uncompressed WAV clip would exceed 5 MB. Choose a shorter section.");
    const buffer = new ArrayBuffer(size);
    const view = new DataView(buffer);
    const write = (offset, text) => [...text].forEach((character, i) => view.setUint8(offset + i, character.charCodeAt(0)));
    write(0, "RIFF"); view.setUint32(4, size - 8, true); write(8, "WAVE");
    write(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
    view.setUint16(22, audio.numberOfChannels, true); view.setUint32(24, audio.sampleRate, true);
    view.setUint32(28, audio.sampleRate * audio.numberOfChannels * 2, true);
    view.setUint16(32, audio.numberOfChannels * 2, true); view.setUint16(34, 16, true);
    write(36, "data"); view.setUint32(40, size - 44, true);
    const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
    let offset = 44;
    for (let frame = first; frame < last; frame++) {
      for (const channel of channels) {
        const value = Math.max(-1, Math.min(1, channel[frame]));
        view.setInt16(offset, value < 0 ? value * 32768 : value * 32767, true);
        offset += 2;
      }
    }
    return new Blob([buffer], { type: "audio/wav" });
  } finally {
    await context.close();
  }
}

export async function trimVideo(video, start, end) {
  if (!Number.isFinite(video.duration) || start < 0 || end <= start || end > video.duration + .001) {
    throw new Error("Choose a valid start and end within the video duration.");
  }
  if (typeof video.captureStream !== "function" || typeof MediaRecorder !== "function") {
    throw new Error("Video trimming is not supported by this browser. Use a browser with video capture support or replace an externally edited file.");
  }
  const mime = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]
    .find(type => MediaRecorder.isTypeSupported(type));
  if (!mime) throw new Error("This browser cannot encode a WebM video clip.");
  video.pause();
  video.currentTime = start;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error("Seeking the video timed out.")), 15000);
    const finish = error => {
      clearTimeout(timer);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      if (error) reject(error); else resolve();
    };
    const onSeeked = () => finish();
    const onError = () => finish(new Error("The video could not be decoded."));
    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    if (!video.seeking && Math.abs(video.currentTime - start) < .01) finish();
  });
  const stream = video.captureStream();
  try {
    if (!stream.getVideoTracks().length) throw new Error("This browser could not capture the video track.");
    const recorder = new MediaRecorder(stream, { mimeType: mime });
    const chunks = [];
    let bytes = 0;
    await new Promise((resolve, reject) => {
      let timer, watchdog, failure;
      const finish = () => {
        clearInterval(timer);
        clearTimeout(watchdog);
        video.pause();
        video.removeEventListener("error", onError);
        if (failure) reject(failure); else resolve();
      };
      const stop = error => {
        if (error && !failure) failure = error;
        if (recorder.state !== "inactive") recorder.stop();
      };
      const onError = () => stop(new Error("The video could not be decoded."));
      recorder.addEventListener("dataavailable", event => {
        bytes += event.data.size;
        if (bytes > MAX_BYTES) stop(new Error("The video clip exceeds 5 MB. Choose a shorter section."));
        else if (event.data.size) chunks.push(event.data);
      });
      recorder.addEventListener("error", event => stop(new Error(`Video recording failed: ${event.error?.message || "unknown error"}`)));
      recorder.addEventListener("stop", finish, { once: true });
      video.addEventListener("error", onError, { once: true });
      recorder.start(250);
      video.play().then(() => {
        timer = setInterval(() => {
          if (video.currentTime >= end || video.ended) stop();
        }, 25);
        watchdog = setTimeout(() => stop(new Error("Video trimming timed out.")), (end - start + 30) * 1000);
      }).catch(error => stop(new Error(`Could not play the video for trimming: ${error.message}`)));
    });
    if (!bytes) throw new Error("The browser produced an empty video clip.");
    return new Blob(chunks, { type: "video/webm" });
  } finally {
    video.pause();
    for (const track of stream.getTracks()) track.stop();
  }
}
