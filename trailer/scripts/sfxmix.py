"""Shared SFX mixer for the teaser and the trailer: approved sound/sfx/lib clips placed on frames, no music, no voice.
Layer = (clip, src_start_s, at_s, length_s, gain_dB, fade_in_s, fade_out_s). Master: one fixed gain (never dynamic
loudnorm: it lifted the quiet passages and flattened the hits), a peak limiter, -14 LUFS-I target, <= -1.5 dBFS."""
import subprocess, os
T = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB = os.path.join(T, 'sound', 'sfx', 'lib')


def mix(LAYERS, out, length, limit=0.76, rounds=3):
    args = ['ffmpeg', '-nostdin', '-v', 'error', '-y']
    fl = []
    for i, (clip, ss, at, ln, g, fi, fo) in enumerate(LAYERS):
        args += ['-i', os.path.join(LIB, clip + '.wav')]
        fl.append('[%d:a]aformat=sample_rates=48000:channel_layouts=stereo,atrim=%.3f:%.3f,asetpts=PTS-STARTPTS,'
                  'afade=t=in:d=%.3f,afade=t=out:st=%.3f:d=%.3f,volume=%ddB,adelay=%d|%d[l%d]'
                  % (i, ss, ss + ln, max(fi, 0.005), ln - fo, fo, g, at * 1000, at * 1000, i))
    # an exact-length silent bed fixes the mix's length (apad stopped at the last sound for some lengths)
    args += ['-f', 'lavfi', '-t', '%g' % length, '-i', 'anullsrc=r=48000:cl=stereo']
    fl.append(''.join('[l%d]' % i for i in range(len(LAYERS))) + '[%d:a]amix=inputs=%d:normalize=0:duration=longest,'
              'atrim=0:%g[m]' % (len(LAYERS), len(LAYERS) + 1, length))
    raw = out + '.raw.wav'
    subprocess.run(args + ['-filter_complex', ';'.join(fl), '-map', '[m]', '-ar', '48000', '-c:a', 'pcm_f32le', raw], check=True)

    def integrated(path):
        r = subprocess.run(['ffmpeg', '-nostdin', '-nostats', '-i', path, '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
        return float(r[r.rindex('I:'):].split()[1])
    gain = -14.0
    for _ in range(rounds):  # the limiter shaves the hits, so re-measure and top up
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', raw, '-af',
                        'volume=%.2fdB,alimiter=limit=%.2f:attack=1:release=60:level=disabled,afade=t=out:st=%g:d=0.5' % (gain, limit, length - 0.5),
                        '-ar', '48000', out], check=True)
        i = integrated(out)
        if abs(i + 14) < 0.3:
            break
        gain += -14 - i if _ else -14 - integrated(raw) - gain
    os.remove(raw)
    print('mix ->', out, 'I=%.1f LUFS gain=%.1f dB' % (i, gain))
