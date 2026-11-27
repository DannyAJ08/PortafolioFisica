# Genera las dos muestras de audio del Tema 11 por síntesis aditiva.
# Uso: python gen_audio.py audio
import numpy as np, wave, sys
out = sys.argv[1]
fs, f0, T = 44100, 440.0, 2.5
t = np.arange(int(fs*T))/fs
recetas = {
  "muestra-A-flauta": {1:1.0, 2:0.20, 3:0.07, 4:0.03},
  "muestra-B-clarinete": {n:1.0/n for n in range(1,16,2)},
}
env = np.ones_like(t)
a, r = int(0.03*fs), int(0.25*fs)
env[:a] = np.linspace(0,1,a); env[-r:] = np.linspace(1,0,r)
sig = {}
for nombre, A in recetas.items():
    y = sum(amp*np.sin(2*np.pi*n*f0*t) for n, amp in A.items())
    y = y/np.sqrt(np.mean(y**2))  # RMS = 1
    sig[nombre] = y
k = 0.643  # misma RMS para las dos (mismo volumen); pico máximo 0,9
for nombre, y in sig.items():
    y = k*y*env
    print(nombre, "pico", round(np.max(np.abs(y)),3))
    pcm = (y*32767).astype(np.int16)
    with wave.open(f"{out}/{nombre}.wav","wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(fs); w.writeframes(pcm.tobytes())
    # verificación: FFT de 1 s del tramo estable
    seg = pcm[fs//2: fs//2+fs].astype(float)
    X = np.abs(np.fft.rfft(seg))/len(seg)*2
    amps = [X[int(n*f0)] for n in range(1,9)]
    print("  armónicos 1-8 (rel):", [round(v/amps[0],3) for v in amps])
