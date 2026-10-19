# Native audio probes

These authored stereo silence samples verify `OfflineAudioContext.decodeAudioData` in the actual browser or Electron renderer. They are never played. Each contains approximately 100 ms at 44.1 kHz, except Opus at 48 kHz. A successful probe verifies only its codec/container combination; a particular file can still use an unsupported profile or be damaged.

| File | Encoded input |
| --- | --- |
| `mp3.mp3` | MP3 |
| `pcm.wav` | WAV, signed 16-bit little-endian PCM |
| `flac.flac` | FLAC |
| `aac-lc.m4a` | MP4/M4A, AAC-LC |
| `opus.m4a` | MP4/M4A, Opus |
| `alac.m4a` | MP4/M4A, ALAC |
| `opus.ogg` | Ogg, Opus |
| `vorbis.ogg` | Ogg, Vorbis |

The samples were generated from digital silence during the native audio import experiment. Fixture creation used FFmpeg and the macOS audio encoder; neither tool is used or distributed by the probe or import implementation. The files contain no third-party recordings.
