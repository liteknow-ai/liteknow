#!/usr/bin/env python3
"""Integration test for audio transcription with a real audio file.

Usage:
    # Test with default audio file path
    python test_audio_file.py

    # Specify a different audio file
    python test_audio_file.py /path/to/audio.m4a

    # Test with a remote URL directly
    python test_audio_file.py http://example.com/audio.mp3

    # Output formats: --format json (default), --format text, --format srt
    python test_audio_file.py --format srt

    # Disable speaker detection: --no-speakers
    python test_audio_file.py --no-speakers

Requirements:
    - whisperx (with pyannote.audio for speaker diarization)
    - ffmpeg (for audio conversion)
    - torch (with CUDA recommended)
"""

import argparse
import asyncio
import json
import logging
import os
import sys
import tempfile
import time
from pathlib import Path

# Add parent dir to path so the plugin can be imported
sys.path.insert(0, str(Path(__file__).resolve().parent))

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("test_audio_file")


def check_dependencies():
    """Check if required dependencies are available."""
    missing = []

    try:
        import whisperx  # noqa
    except ImportError:
        missing.append("whisperx")

    try:
        import torch  # noqa
    except ImportError:
        missing.append("torch")

    try:
        import httpx  # noqa
    except ImportError:
        missing.append("httpx")

    import subprocess

    try:
        subprocess.run(["ffmpeg", "-version"], capture_output=True, check=True)
    except (FileNotFoundError, subprocess.CalledProcessError):
        missing.append("ffmpeg")

    if missing:
        print(f"Missing dependencies: {', '.join(missing)}")
        print()
        print("Install them:")
        print("  pip install whisperx torch httpx")
        print("  # ffmpeg: https://ffmpeg.org/download.html")
        print()
        print("Note: whisperx requires a GPU with CUDA for reasonable performance.")
        print("On CPU it will work but be very slow.")
        return False

    return True


def get_audio_path(path_arg: str | None) -> Path | None:
    """Resolve the audio file path. Returns None when using URL mode."""
    if path_arg is None:
        logger.info("Please provide an audio file path or URL as argument.")
        return None

    if path_arg.startswith(("http://", "https://", "ftp://")):
        return None  # URL mode

    p = Path(path_arg)
    if not p.exists():
        logger.error("Audio file not found: %s", p)
        return None
    return p


def ensure_local_server(audio_path: Path) -> str:
    """Start a temporary HTTP server to serve the audio file, return the URL."""
    import secrets
    import threading
    from http.server import HTTPServer, SimpleHTTPRequestHandler

    token = secrets.token_hex(8)
    serve_dir = audio_path.parent.resolve()

    class _Handler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(serve_dir), **kwargs)

        def log_message(self, fmt, *args):
            logger.debug("HTTP: " + fmt, *args)

    server = HTTPServer(("127.0.0.1", 0), _Handler)
    port = server.server_address[1]
    filename = audio_path.name

    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()

    url = f"http://127.0.0.1:{port}/{filename}?token={token}"
    logger.info("Local HTTP server started on port %d", port)
    logger.info("Serving: %s", url)
    return url


async def run_transcription(audio_url: str, **kwargs) -> dict:
    """Run the full transcription pipeline and return timing info."""
    from plugin_audio_transcription.service import transcribe

    logger.info("=" * 60)
    logger.info("Starting transcription")
    logger.info("  URL:      %s", audio_url)
    logger.info("  Language: %s", kwargs.get("language", "auto"))
    logger.info("  Speakers: %s", kwargs.get("speaker_detection", True))
    logger.info("  Format:   %s", kwargs.get("response_format", "json"))
    logger.info("=" * 60)

    start = time.time()

    result = await transcribe(audio_url=audio_url, **kwargs)

    elapsed = time.time() - start

    logger.info("=" * 60)
    logger.info("Transcription complete!")
    logger.info("  Duration: %.1f seconds (audio: %.1fs)", elapsed, result.duration_seconds)
    logger.info("  Language: %s", result.language)
    logger.info("  Speakers: %s", result.speakers)
    logger.info("  Segments: %d", len(result.segments))
    logger.info("  RTF:      %.2f", elapsed / max(result.duration_seconds, 1))
    logger.info("=" * 60)

    return {
        "result": result,
        "elapsed_seconds": elapsed,
        "rtf": elapsed / max(result.duration_seconds, 1),
    }


def save_output(result, audio_path: Path | None, fmt: str, output_dir: Path):
    """Save transcription output to files."""
    output_dir.mkdir(parents=True, exist_ok=True)

    source_name = (
        audio_path.stem
        if audio_path
        else f"transcript_{time.strftime('%Y%m%d_%H%M%S')}"
    )

    files_created = []

    # Full JSON result
    json_path = output_dir / f"{source_name}_result.json"
    json_data = {
        "text": result.text,
        "segments": [
            {"start": s.start, "end": s.end, "text": s.text, "speaker": s.speaker}
            for s in result.segments
        ],
        "speakers": result.speakers,
        "language": result.language,
        "duration_seconds": result.duration_seconds,
    }
    json_path.write_text(
        json.dumps(json_data, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    files_created.append(json_path)
    logger.info("JSON output: %s", json_path)

    # Plain text
    txt_path = output_dir / f"{source_name}.txt"
    txt_path.write_text(result.text, encoding="utf-8")
    files_created.append(txt_path)
    logger.info("Text output: %s", txt_path)

    # SRT if segments exist
    if result.segments:
        srt_path = output_dir / f"{source_name}.srt"
        from plugin_audio_transcription.service import _format_as_srt

        srt_content = _format_as_srt(result.segments)
        srt_path.write_text(srt_content, encoding="utf-8")
        files_created.append(srt_path)
        logger.info("SRT output:  %s", srt_path)

    # Speaker summary
    if result.speakers:
        summary_path = output_dir / f"{source_name}_speakers.txt"
        speaker_segments = {}
        for s in result.segments:
            spk = s.speaker or "unknown"
            speaker_segments.setdefault(spk, []).append(s.text)
        lines = []
        for spk, texts in speaker_segments.items():
            lines.append(f"[{spk}]")
            for t in texts:
                lines.append(f"  {t}")
            lines.append("")
        summary_path.write_text("\n".join(lines), encoding="utf-8")
        files_created.append(summary_path)
        logger.info("Speakers:    %s", summary_path)

    return files_created


async def main():
    parser = argparse.ArgumentParser(description="Test audio transcription with a real file")
    parser.add_argument("audio", nargs="?", help="Audio file path or URL")
    parser.add_argument("--language", default="auto", help="Language: auto/zh/en/multilingual")
    parser.add_argument("--format", default="json", choices=["json", "text", "srt"],
                        help="Output format")
    parser.add_argument("--no-speakers", action="store_false", dest="speakers",
                        help="Disable speaker detection")
    parser.add_argument("--output-dir", default=None,
                        help="Output directory (default: ./output/)")
    parser.add_argument("--skip-deps-check", action="store_true",
                        help="Skip dependency check")

    args = parser.parse_args()

    # Dependency check
    if not args.skip_deps_check:
        if not check_dependencies():
            logger.warning("Proceeding anyway (tests may fail at runtime).")

    # Resolve audio source
    audio_path = get_audio_path(args.audio)

    if audio_path:
        logger.info("Audio file: %s (%.1f MB)", audio_path, audio_path.stat().st_size / 1e6)
        audio_url = ensure_local_server(audio_path)
    elif args.audio and args.audio.startswith(("http://", "https://")):
        audio_url = args.audio
        logger.info("Audio URL:  %s", audio_url)
    else:
        logger.error("No audio source available. Provide a file path or URL.")
        sys.exit(1)

    # Output directory
    output_dir = Path(args.output_dir or "output")
    if audio_path:
        output_dir = output_dir / audio_path.stem

    # Run transcription
    try:
        info = await run_transcription(
            audio_url,
            language=args.language,
            speaker_detection=args.speakers,
            response_format=args.format,
        )
    except Exception as e:
        logger.exception("Transcription failed")
        sys.exit(1)

    result = info["result"]

    # Print summary
    print()
    print("=" * 60)
    print("TRANSCRIPTION RESULT")
    print("=" * 60)
    print(f"Duration: {result.duration_seconds:.1f}s audio in {info['elapsed_seconds']:.1f}s (RTF={info['rtf']:.2f})")
    print(f"Language: {result.language}")
    print(f"Speakers: {len(result.speakers)} detected: {result.speakers}")
    print(f"Segments: {len(result.segments)}")
    print()
    print("--- TEXT ---")
    print(result.text[:2000])
    if len(result.text) > 2000:
        print(f"... ({len(result.text) - 2000} more characters)")
    print()
    print("--- SEGMENTS (first 10) ---")
    for seg in result.segments[:10]:
        speaker = f"[{seg.speaker}] " if seg.speaker else ""
        print(f"  {seg.start:6.1f}-{seg.end:6.1f}s  {speaker}{seg.text}")
    if len(result.segments) > 10:
        print(f"  ... ({len(result.segments) - 10} more segments)")

    # Save output files
    files = save_output(result, audio_path, args.format, output_dir)
    print()
    print("--- OUTPUT FILES ---")
    for f in files:
        print(f"  {f}")

    print()
    logger.info("All done!")


if __name__ == "__main__":
    asyncio.run(main())
