import type { Piece } from '../../../src/core';
import { mp4, webm, type Sample } from './mux';
import { createRaster } from './raster';
import { Zip } from './zip';

export type Format = 'video' | 'frames' | 'still';
export interface Job {
  piece: Piece<any>;
  format: Format;
  width: number;
  height: number;
  fps: number;
  /** Only for a still. */
  time: number;
  /** Base of the names inside a ZIP. */
  name: string;
  /** Video has no transparency: this goes behind it. */
  ground: string;
  /** The piece is live DOM, not canvases. */
  dom: boolean;
  codec: Codec | null;
  signal: AbortSignal;
  /** Called right after a frame is composed, while its pixels are still on `canvas`. */
  onFrame(canvas: HTMLCanvasElement, index: number, total: number): void;
}
export interface Codec {
  codec: string;
  ext: 'mp4' | 'webm';
  label: string;
}

const bad = new Set<string>();
/** An encoder that promised support and then failed is not asked again. */
export const distrust = (c: Codec) => bad.add(c.label);

/** [largest frame, blocks per second, level byte] from the H.264 table. */
const levels = [[3600, 108000, '1f'], [8192, 245760, '28'], [8704, 522240, '2a'], [22080, 589824, '32'], [36864, 983040, '33'], [36864, 2073600, '34']] as const;
const bitrate = (w: number, h: number, fps: number) => Math.round(Math.min(80e6, Math.max(2e6, w * h * fps * 0.15)));

/** The best codec this browser really offers for a size, or null. */
export async function findCodec(width: number, height: number, fps: number): Promise<Codec | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  const level = levels.find(([size, rate]) => blocks <= size && blocks * fps <= rate)?.[2];
  const list: Codec[] = [
    ...(level ? ['6400', '4d00', '42e0'].map((p): Codec => ({ codec: `avc1.${p}${level}`, ext: 'mp4', label: 'MP4 · H.264' })) : []),
    { codec: blocks * fps > 245760 ? 'vp09.00.51.08' : 'vp09.00.41.08', ext: 'webm', label: 'WebM · VP9' },
    { codec: 'vp8', ext: 'webm', label: 'WebM · VP8' },
  ];
  for (const c of list) {
    if (bad.has(c.label)) continue;
    const ok = await VideoEncoder.isConfigSupported(config(c, width, height, fps)).then((r) => r.supported, () => false);
    if (ok) return c;
  }
  return null;
}
const config = (c: Codec, width: number, height: number, fps: number): VideoEncoderConfig => ({
  codec: c.codec, width, height, framerate: fps, bitrate: bitrate(width, height, fps), latencyMode: 'quality',
  ...(c.ext === 'mp4' ? { avc: { format: 'avc' as const } } : {}),
});

/** Give the page a turn. A message is not throttled in a background tab the way a timer is. */
const breathe = () => new Promise<void>((done) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); done(); };
  port2.postMessage(0);
});

export async function expose(job: Job): Promise<Blob> {
  const { piece, width, height, fps, format, signal } = job;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: true })!;
  const png = () => new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('png'))), 'image/png'));
  const total = format === 'still' ? 1 : Math.max(1, Math.round(piece.duration * fps));

  const samples: Sample[] = [];
  let details: VideoDecoderConfig | undefined;
  let broken: Error | undefined;
  let encoder: VideoEncoder | undefined;
  if (format === 'video') {
    encoder = new VideoEncoder({
      output(chunk, meta) {
        details ??= meta?.decoderConfig;
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        samples.push({ data, key: chunk.type === 'key', frame: Math.round((chunk.timestamp * fps) / 1e6) });
      },
      error(e) { broken = new EncoderError(e.message); },
    });
    encoder.configure(config(job.codec!, width, height, fps));
  }
  const zip = format === 'frames' ? new Zip() : null;
  const digits = String(total).length;
  const raster = job.dom ? createRaster(width, height) : null;
  let still: Blob | undefined;

  try {
    const range = format === 'still' ? { from: job.time, to: job.time + 1 / fps } : {};
    await piece.capture({ width, height, fps, ...range }, async (root, i) => {
      signal.throwIfAborted();
      if (broken) throw broken;
      // The layers must be copied before anything is awaited: WebGL forgets a frame once it was shown.
      ctx.clearRect(0, 0, width, height);
      if (raster) await raster(root, ctx);
      else for (const layer of root.querySelectorAll('canvas')) ctx.drawImage(layer, 0, 0, width, height);
      job.onFrame(canvas, i, total);
      if (encoder) {
        ctx.globalCompositeOperation = 'destination-over';
        ctx.fillStyle = job.ground;
        ctx.fillRect(0, 0, width, height);
        ctx.globalCompositeOperation = 'source-over';
        const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps), alpha: 'discard' });
        try { encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 }); }
        catch (e) { throw broken ?? new EncoderError(String(e)); } // it closed itself between two frames
        finally { frame.close(); }
        while (encoder.encodeQueueSize > 3 && !broken && !signal.aborted) await new Promise((r) => setTimeout(r, 4));
      } else if (zip) await zip.add(`${job.name}/${job.name}_${String(i + 1).padStart(digits, '0')}.png`, await png());
      else still = await png();
      await breathe();
    });
    signal.throwIfAborted();
    if (encoder) {
      await encoder.flush().catch((e) => { broken ??= new EncoderError(String(e)); });
      if (broken) throw broken;
      if (samples.length !== total) throw new EncoderError(`${samples.length}/${total}`);
      const track = { width, height, fps, codec: job.codec!.codec, color: details?.colorSpace, description: details?.description ? view(details.description) : undefined };
      if (job.codec!.ext === 'mp4' && !track.description) throw new EncoderError('no avcC');
      return (job.codec!.ext === 'mp4' ? mp4 : webm)(track, samples);
    }
    return zip ? zip.close() : still!;
  } finally {
    if (encoder && encoder.state !== 'closed') encoder.close();
    canvas.width = canvas.height = 0;
  }
}
export class EncoderError extends Error {}
const view = (d: AllowSharedBufferSource) => (ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : new Uint8Array(d));
