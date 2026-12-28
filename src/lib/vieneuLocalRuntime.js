// VieNeu-TTS chay tren may chu local cua AD (goi cai o D: chay-server.bat).
// Ban web chi goi http://localhost:8000 khi AD mo chuong trinh do.
export const VIENEU_SERVER_STORAGE_KEY = "timeline-studio-vieneu-server";
export const VIENEU_DEFAULT_SERVER = "http://localhost:8000";

export function getVieneuServer() {
  try {
    const saved = window.localStorage.getItem(VIENEU_SERVER_STORAGE_KEY);
    if (saved) return saved.replace(/\/+$/, "");
  } catch { /* trinh duyet chan luu tru */ }
  return VIENEU_DEFAULT_SERVER;
}

export function setVieneuServer(value) {
  const clean = String(value || "").trim().replace(/\/+$/, "") || VIENEU_DEFAULT_SERVER;
  try { window.localStorage.setItem(VIENEU_SERVER_STORAGE_KEY, clean); } catch { /* bo qua */ }
  return clean;
}

function serverError(server) {
  return new Error(
    `Chưa kết nối được máy chủ VieNeu tại ${server}. Hãy mở chương trình TTS local trên máy AD trước (chay-server.bat ở ổ D), kiểm tra đúng cổng, rồi thử lại.`,
  );
}

export async function checkVieneuServer(server = getVieneuServer()) {
  let response;
  try {
    response = await fetch(`${server}/health`, { signal: AbortSignal.timeout(6000) });
  } catch {
    throw serverError(server);
  }
  if (!response.ok) throw serverError(server);
  return response.json().catch(() => ({ ok: true }));
}

export async function predictVieneuVoice({ text, voiceName }, onProgress) {
  const server = getVieneuServer();
  onProgress?.({ progress: 15 });
  let response;
  try {
    response = await fetch(`${server}/v1/audio/speech`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "vieneu-tts",
        input: text,
        voice: voiceName,
        response_format: "wav",
      }),
      signal: AbortSignal.timeout(300000),
    });
  } catch {
    throw serverError(server);
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `Máy chủ VieNeu báo lỗi ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ""}. Kiểm tra cửa sổ chay-server.bat trên máy AD.`,
    );
  }
  const blob = await response.blob();
  if (!blob.size) throw new Error("Máy chủ VieNeu trả về audio rỗng. Thử lại với câu ngắn hơn.");
  onProgress?.({ progress: 100 });
  return new Blob([blob], { type: "audio/wav" });
}
