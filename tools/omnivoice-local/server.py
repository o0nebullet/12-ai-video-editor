"""May chu OmniVoice local cho Timeline Studio (nhan ban giong).

Chay tren may AD, chi nghe 127.0.0.1:8001 (tach rieng VieNeu cong 8000).
Ban web Timeline Studio goi vao day khi AD mo chay-server.bat.
Ghi am mau chi xu ly tren may AD, khong gui ra ngoai.

OmniVoice: k2-fsa/OmniVoice, ma nguon Apache-2.0, trong so model
CC-BY-NC (phi thuong mai) do du lieu huan luyen. Chi dung giong mau
ma AD co quyen dung, khong mao danh nguoi khac.
Doi model bang bien moi truong OMNIVOICE_MODEL (vi du ban tieng Viet
splendor1811/omnivoice-vietnamese) truoc khi chay.
"""
import base64
import io
import json
import os
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = "127.0.0.1"
PORT = int(os.environ.get("OMNIVOICE_PORT", "8001"))
MODEL_NAME = os.environ.get("OMNIVOICE_MODEL", "k2-fsa/OmniVoice")

_model = None
_lock = threading.Lock()


def get_model():
    global _model
    if _model is None:
        import torch
        from omnivoice import OmniVoice

        if torch.cuda.is_available():
            device, dtype = "cuda:0", torch.float16
        else:
            device, dtype = "cpu", torch.float32
        print(f"Nap OmniVoice {MODEL_NAME} tren {device} (lan dau tai model ve o D, cho vai phut)...", flush=True)
        _model = OmniVoice.from_pretrained(MODEL_NAME, device_map=device, dtype=dtype)
        print("OmniVoice san sang.", flush=True)
    return _model


class Handler(BaseHTTPRequestHandler):
    def _headers(self, status, content_type="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()

    def do_OPTIONS(self):
        self._headers(204)

    def do_GET(self):
        if self.path.rstrip("/") in ("/health", "/v1/models"):
            body = json.dumps(
                {"ok": True, "model": MODEL_NAME, "engine": "omnivoice", "loaded": _model is not None}
            ).encode()
            self._headers(200)
            self.wfile.write(body)
        else:
            self._headers(404)
            self.wfile.write(b'{"error":"not found"}')

    def do_POST(self):
        if self.path.rstrip("/") != "/v1/audio/speech":
            self._headers(404)
            self.wfile.write(b'{"error":"not found"}')
            return
        tmp_path = None
        try:
            length = int(self.headers.get("Content-Length", "0"))
            payload = json.loads(self.rfile.read(length) or b"{}")
            text = str(payload.get("input", "")).strip()
            ref_text = str(payload.get("ref_text", "")).strip()
            ref_b64 = str(payload.get("ref_audio_b64", "")).strip()
            ref_name = os.path.basename(str(payload.get("ref_audio_name", "ref.wav"))) or "ref.wav"
            try:
                speed = float(payload.get("speed", 1.0))
            except (TypeError, ValueError):
                speed = 1.0
            speed = min(1.5, max(0.5, speed))
            if not text:
                raise ValueError("Thieu noi dung chu can doc")
            if len(text) > 2000:
                raise ValueError("Doan chu qua dai, toi da 2000 ky tu moi lan")
            if not ref_b64:
                raise ValueError("Thieu ghi am mau: chon doan ghi am giong mau 3-10 giay trong Timeline Studio")
            suffix = os.path.splitext(ref_name)[1].lower() or ".wav"
            if suffix not in (".wav", ".mp3", ".m4a", ".ogg", ".flac"):
                suffix = ".wav"
            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
                tmp.write(base64.b64decode(ref_b64))
                tmp_path = tmp.name
            with _lock:
                model = get_model()
                kwargs = {"text": text, "ref_audio": tmp_path, "speed": speed}
                if ref_text:
                    kwargs["ref_text"] = ref_text
                # Khong co ref_text thi OmniVoice tu nhan dang bang Whisper.
                audio = model.generate(**kwargs)
            import soundfile as sf

            buf = io.BytesIO()
            sf.write(buf, audio[0], 24000, format="WAV")
            self._headers(200, "audio/wav")
            self.wfile.write(buf.getvalue())
        except Exception as exc:  # bao loi ro cho ban web hien thi
            body = json.dumps({"error": str(exc)}, ensure_ascii=False).encode()
            self._headers(500)
            self.wfile.write(body)
        finally:
            if tmp_path and os.path.exists(tmp_path):
                os.unlink(tmp_path)

    def log_message(self, fmt, *args):
        print(fmt % args, flush=True)


if __name__ == "__main__":
    print(f"OmniVoice local dang nghe http://{HOST}:{PORT} - giu cua so nay mo khi dung Timeline Studio", flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
