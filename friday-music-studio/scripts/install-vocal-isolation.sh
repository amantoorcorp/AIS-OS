#!/bin/sh
# Installs Demucs (vocal separation) into the app's own folder. Runs on this Mac, about 0.5 GB.
# Also fetches the speech model that hears sung words best (about 0.6 GB).
set -e
DATA="$HOME/Library/Application Support/friday-music-studio"
mkdir -p "$DATA/tools" "$DATA/models"
cd "$DATA/tools"
uv venv --python 3.11 venv
uv pip install --python venv/bin/python "torch==2.5.1" "torchaudio==2.5.1" "numpy<2" demucs soundfile
curl -L -o "$DATA/models/ggml-large-v3-turbo-q5_0.bin" https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin
echo "Done. Auto timing now separates the singing first."
