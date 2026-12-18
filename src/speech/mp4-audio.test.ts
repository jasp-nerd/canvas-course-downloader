// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { readAudioTrack } from './mp4-audio';

const support = (name: string) => readFileSync(`tests/support/${name}`);

// tone.mp4 is three seconds of test picture and a tone; tone.aac is the sound
// ffmpeg takes out of it, packet by packet.
it('takes the sound out of an MP4 exactly as ffmpeg does', async () => {
  const track = await readAudioTrack(new Blob([support('tone.mp4')]));
  expect(track?.seconds).toBeCloseTo(3, 0);
  const whole = await track!.piece(0, Infinity);
  expect(Buffer.from(whole!.data).equals(support('tone.aac'))).toBe(true);
  // A later piece starts just before the time asked for, and says when.
  const later = await track!.piece(1, 2);
  expect(later!.start).toBeLessThanOrEqual(1);
  expect(later!.start).toBeGreaterThan(0.8);
  expect(support('tone.aac').includes(Buffer.from(later!.data))).toBe(true);
  // Something that is not an MP4.
  expect(await readAudioTrack(new Blob([support('tone.aac')]))).toBeNull();
  // An index that claims billions of packets is turned down, not believed.
  const lying = Buffer.from(support('tone.mp4'));
  for (let at = lying.indexOf('stsz'); at >= 0; at = lying.indexOf('stsz', at + 4))
    lying.writeUInt32BE(0xfffffff0, at + 12);
  expect(await readAudioTrack(new Blob([lying]))).toBeNull();
});
