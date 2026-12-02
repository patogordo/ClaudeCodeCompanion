#!/usr/bin/env python3
"""Converte um áudio (mp3, ogg, wav...) em musica.h: PCM de 8 bits sem sinal, mono, 16 kHz, para o poc-audio.ino.

Uso: python3 converter.py musica.mp3 [segundos=25] [início=0]
Precisa do ffmpeg. 16 kHz x 8 bits = 16 KB por segundo; com a partição padrão cabem uns 50 s.
"""
import subprocess
import sys
from pathlib import Path

RATE = 16000
src = sys.argv[1]
secs = sys.argv[2] if len(sys.argv) > 2 else "25"
start = sys.argv[3] if len(sys.argv) > 3 else "0"

# Alto-falante de 40 mm não toca grave: o passa-alta tira o que só gastaria potência. Compressor forte + limitador
# deixam a música perto do volume máximo do PWM o tempo todo (soa mais alto, com menos dinâmica).
pcm = subprocess.run(
    ["ffmpeg", "-v", "error", "-ss", start, "-t", secs, "-i", src,
     "-af", "highpass=f=300,acompressor=threshold=-35dB:ratio=10:attack=3:release=80:makeup=20,volume=9dB,"
     "alimiter=limit=0.97:level=false,afade=t=out:st="
     + str(float(secs) - 1.5) + ":d=1.5",
     "-ac", "1", "-ar", str(RATE), "-f", "u8", "-"],
    check=True, capture_output=True).stdout
assert len(pcm) > RATE, "áudio vazio ou curto demais"

rows = (", ".join(str(b) for b in pcm[i:i + 32]) for i in range(0, len(pcm), 32))
out = Path(__file__).with_name("musica.h")
out.write_text(f"// Gerado pelo converter.py a partir de {Path(src).name}. Não edite.\n"
               f"#define MUSICA_RATE {RATE}\n"
               f"const uint8_t MUSICA[{len(pcm)}] = {{\n" + ",\n".join(rows) + "\n};\n")
print(f"{out}: {len(pcm) / RATE:.1f} s, {len(pcm) // 1024} KB")
