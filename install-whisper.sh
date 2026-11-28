#!/usr/bin/env bash
# Pasang whisper.cpp + model (subtitle per kata). Jalan di Termux maupun Linux/VPS.
# Pakai: bash install-whisper.sh [base|small|tiny]
set -e
M="${1:-base}"
if [ -n "${PREFIX:-}" ] && command -v pkg >/dev/null 2>&1; then pkg install -y git cmake clang make ffmpeg; fi
cd ~
[ -d whisper.cpp ] || git clone --depth 1 https://github.com/ggml-org/whisper.cpp.git
cd whisper.cpp
cmake -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build -j2 --config Release --target whisper-cli
bash models/download-ggml-model.sh "$M"
ls build/bin/whisper-cli "models/ggml-$M.bin"
echo "Whisper siap. Restart server (node server.js)."
