"""How close each take is to a reference (log-mel correlation), plus spectral flatness and HF content.
  crafting-sound run analysis simil.py REF FILE..."""
import sys, os
import numpy as np, soundfile as sf, librosa


def mel(p):
    y, sr = sf.read(p, always_2d=True)
    y = librosa.resample(y.mean(1).astype(np.float32), orig_sr=sr, target_sr=22050)
    M = librosa.power_to_db(librosa.feature.melspectrogram(y=y, sr=22050, n_mels=64, hop_length=512) + 1e-10)
    return M, y


R, _ = mel(sys.argv[1])
for p in sys.argv[2:]:
    M, y = mel(p)
    n = min(M.shape[1], R.shape[1])
    a, b = M[:, :n] - M[:, :n].mean(), R[:, :n] - R[:, :n].mean()
    r = float((a * b).sum() / np.sqrt((a ** 2).sum() * (b ** 2).sum()))
    S = np.abs(librosa.stft(y, n_fft=2048))
    f = librosa.fft_frequencies(sr=22050, n_fft=2048)
    hf = 10 * np.log10(S[f > 3000].sum() ** 2 / (S.sum() ** 2) + 1e-12)
    print(f"{os.path.basename(p):26s} melCorrToRef {r:.3f}  HF>3k share {hf:6.1f} dB")
