"""Keep only the sustained hum of an ACE-Step take: HPSS harmonic part (strong margin), HP 90 Hz, LP 1.5 kHz.
  crafting-sound run analysis humclean.py OUTDIR FILE.wav [FILE.wav ...]
A take whose cleaned version still fails screen.py is dropped, not used."""
import sys, os
import numpy as np, soundfile as sf, librosa
from scipy.signal import butter, sosfiltfilt

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
for p in sys.argv[2:]:
    y, sr = sf.read(p, always_2d=True)
    chans = []
    for c in range(y.shape[1]):
        S = librosa.stft(y[:, c].astype(np.float32), n_fft=4096, hop_length=1024)
        H, _ = librosa.decompose.hpss(S, kernel_size=(31, 63), margin=(3.0, 1.0))
        h = librosa.istft(H, hop_length=1024, length=y.shape[0])
        chans.append(h)
    h = np.stack(chans, 1)
    h = sosfiltfilt(butter(4, 90, "highpass", fs=sr, output="sos"), h, axis=0)
    h = sosfiltfilt(butter(4, 1500, "lowpass", fs=sr, output="sos"), h, axis=0)
    h *= 0.89 / (np.abs(h).max() + 1e-9)
    name = os.path.join(out, os.path.basename(p).replace(".wav", "-hum.wav"))
    sf.write(name, h, sr, subtype="PCM_24")
    print(name)
