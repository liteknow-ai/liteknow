"""Test FunASR engine against a real audio file.

Usage:
    python test_funasr.py <path-to-audio-file>
"""

import asyncio
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path


async def main():
    if len(sys.argv) < 2:
        print("Usage: python test_funasr.py <path-to-audio-file>")
        sys.exit(1)

    audio_path = Path(sys.argv[1])
    if not audio_path.exists():
        print(f"File not found: {audio_path}")
        sys.exit(1)

    print(f"File: {audio_path} ({audio_path.stat().st_size / 1024:.0f} KB)")

    # Step 1: Convert to 16kHz mono WAV via ffmpeg
    wav_path = audio_path.with_suffix(".wav")
    if wav_path.exists():
        wav_path.unlink()

    ffmpeg_path = shutil.which("ffmpeg")
    if not ffmpeg_path:
        print("ffmpeg not found in PATH")
        sys.exit(1)

    print(f"Converting to WAV via ffmpeg ({ffmpeg_path})...")
    t0 = time.time()
    subprocess.run([
        ffmpeg_path, "-y",
        "-i", str(audio_path),
        "-ar", "16000",
        "-ac", "1",
        "-sample_fmt", "s16",
        str(wav_path),
    ], check=True, capture_output=True)
    print(f"Converted in {time.time() - t0:.1f}s")

    # Step 2: Initialize FunASR engine
    print("\nInitializing FunASR engine (paraformer-zh, CPU)...")
    t0 = time.time()

    sys.path.insert(0, str(Path(__file__).parent.parent))
    from plugin_audio_transcription.engines.funasr_engine import FunASREngine

    engine = FunASREngine()
    await engine.initialize({
        "device": "cpu",
        "funasr_model": "paraformer-zh",
        "funasr_speaker_diarization": True,
    })
    print(f"Engine initialized in {time.time() - t0:.1f}s")

    # Step 3: Transcribe
    print("\nTranscribing...")
    t0 = time.time()
    result = await engine.transcribe(wav_path, language="zh", speaker_detection=True)
    elapsed = time.time() - t0
    print(f"Transcribed in {elapsed:.1f}s (audio: {result.duration_seconds:.1f}s, "
          f"RTF: {elapsed / max(result.duration_seconds, 1):.2f}x)")

    # Step 4: Output results
    print(f"\n{'='*60}")
    print(f"语言: {result.language}")
    print(f"说话人: {list(set(s.speaker for s in result.segments if s.speaker))}")
    print(f"分段数: {len(result.segments)}")
    print(f"{'='*60}\n")

    for i, seg in enumerate(result.segments, 1):
        speaker = f"[{seg.speaker}] " if seg.speaker else ""
        print(f"{speaker}{seg.text}  ({seg.start:.1f}s - {seg.end:.1f}s)")

    print(f"\n{'='*60}")
    print(f"全文:\n{result.full_text}")
    print(f"{'='*60}")

    # Step 5: Save outputs
    output_dir = Path("output")
    output_dir.mkdir(parents=True, exist_ok=True)
    stem = audio_path.stem
    text_path = output_dir / f"{stem}_funasr.txt"
    json_path = output_dir / f"{stem}_funasr.json"
    text_path.write_text(result.full_text, encoding="utf-8")
    json_path.write_text(json.dumps({
        "text": result.full_text,
        "language": result.language,
        "duration_seconds": result.duration_seconds,
        "segments": [
            {"start": s.start, "end": s.end, "text": s.text, "speaker": s.speaker}
            for s in result.segments
        ],
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nResults saved to:\n  {text_path}\n  {json_path}")

    # Cleanup
    await engine.cleanup()

    # Remove temp WAV
    if wav_path.exists():
        wav_path.unlink()


if __name__ == "__main__":
    asyncio.run(main())
