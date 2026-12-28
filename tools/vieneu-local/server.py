"""May chu VieNeu-TTS local cho Timeline Studio.

Chay tren may AD, chi nghe 127.0.0.1:8000. Ban web Timeline Studio
(Vercel/Netlify/GitHub Pages) goi vao day khi AD mo chay-server.bat.
VieNeu-TTS: Apache-2.0, tac gia Pham Nguyen Ngoc Bao (pnnbao97).
"""
import json
import os
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = "127.0.0.1"
PORT = int(os.environ.get("VIENEU_PORT", "8000"))
VOICES = ["Minh Quân", "Trúc Ly", "Phạm Tuyên", "Ngọc Trân", "Thục Đoan", "Minh Triết"]

_tts = None
_lock = threading.Lock()


def get_tts():
    global _tts
    if _tts is None:
        from vieneu import Vieneu

        _tts = Vieneu(backend="onnx")
    return _tts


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
            body = json.dumps({"ok": True, "model": "vieneu-tts", "voices": VOICES}).encode()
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
        try:
            length = int(self.headers.get("Content-Length", "0"))
            payload = json.loads(self.rfile.read(length) or b"{}")
            text = str(payload.get("input", "")).strip()
            voice = str(payload.get("voice", "Minh Quân")).strip() or "Minh Quân"
            if not text:
                raise ValueError("Thieu noi dung chu can doc")
            if len(text) > 2000:
                raise ValueError("Doan chu qua dai, toi da 2000 ky tu moi lan")
            with _lock:
                tts = get_tts()
                audio = tts.infer(text, voice=voice)
                with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
                    tmp_path = tmp.name
                try:
                    tts.save(audio, tmp_path)
                    with open(tmp_path, "rb") as fh:
                        data = fh.read()
                finally:
                    os.unlink(tmp_path)
            self._headers(200, "audio/wav")
            self.wfile.write(data)
        except Exception as exc:  # bao loi ro cho ban web hien thi
            body = json.dumps({"error": str(exc)}, ensure_ascii=False).encode()
            self._headers(500)
            self.wfile.write(body)

    def log_message(self, fmt, *args):
        print(fmt % args, flush=True)


if __name__ == "__main__":
    print(f"VieNeu local dang nghe http://{HOST}:{PORT} - giu cua so nay mo khi dung Timeline Studio", flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
