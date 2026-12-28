// OmniVoice (k2-fsa/OmniVoice) chay tren may chu local cua AD
// (goi cai o D: chay-server.bat, cong 8001, tach rieng voi VieNeu 8000).
// Nhan ban giong tu doan ghi am mau 3-10 giay + chu mau tuong ung.
// Ghi am mau chi gui toi may chu local cua AD, khong gui ra ngoai.
export const OMNIVOICE_SERVER_STORAGE_KEY = "timeline-studio-omnivoice-server";
export const OMNIVOICE_DEFAULT_SERVER = "http://localhost:8001";

// Ghi am mau giu trong bo nho phien lam viec (khong luu vao trinh duyet).
let reference = null; // { file: File, refText: string }

export function setOmniVoiceReference(file, refText) {
  reference = file ? { file, refText: String(refText || "").trim() } : null;
  return reference;
}

export function getOmniVoiceReference() {
  return reference;
}

export function getOmniVoiceServer() {
  try {
    const saved = window.localStorage.getItem(OMNIVOICE_SERVER_STORAGE_KEY);
    if (saved) return saved.replace(/\/+$/, "");
  } catch { /* trinh duyet chan luu tru */ }
  return OMNIVOICE_DEFAULT_SERVER;
}

export function setOmniVoiceServer(value) {
  const clean = String(value || "").trim().replace(/\/+$/, "") || OMNIVOICE_DEFAULT_SERVER;
  try { window.localStorage.setItem(OMNIVOICE_SERVER_STORAGE_KEY, clean); } catch { /* bo qua */ }
  return clean;
}

function serverError(server) {
  return new Error(
    `Chưa kết nối được máy chủ OmniVoice tại ${server}. Hãy mở chương trình OmniVoice local trên máy AD trước (chay-server.bat trong gói timeline-omnivoice-local ở ổ D), kiểm tra đúng cổng 8001, rồi thử lại.`,
  );
}

export async function checkOmniVoiceServer(server = getOmniVoiceServer()) {
  let response;
  try {
    response = await fetch(`${server}/health`, { signal: AbortSignal.timeout(6000) });
  } catch {
    throw serverError(server);
  }
  if (!response.ok) throw serverError(server);
  return response.json().catch(() => ({ ok: true }));
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] || "");
    reader.onerror = () => reject(new Error("Không đọc được file ghi âm mẫu. Chọn lại file wav/mp3 3-10 giây."));
    reader.readAsDataURL(file);
  });
}

export async function predictOmniVoice({ text, speed = 1 }, onProgress) {
  if (!reference?.file) {
    throw new Error(
      "Chưa chọn ghi âm mẫu cho OmniVoice. Chọn đoạn ghi âm giọng mẫu 3-10 giây (wav/mp3) và nhập chữ mẫu tương ứng trong panel giọng đọc, rồi bấm Tạo giọng.",
    );
  }
  const server = getOmniVoiceServer();
  onProgress?.({ progress: 10 });
  const refAudioB64 = await fileToBase64(reference.file);
  onProgress?.({ progress: 20 });
  let response;
  try {
    response = await fetch(`${server}/v1/audio/speech`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "omnivoice",
        input: text,
        ref_audio_b64: refAudioB64,
        ref_audio_name: reference.file.name || "ref.wav",
        ref_text: reference.refText,
        speed,
        response_format: "wav",
      }),
      signal: AbortSignal.timeout(900000),
    });
  } catch {
    throw serverError(server);
  }
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `Máy chủ OmniVoice báo lỗi ${response.status}${detail ? `: ${detail.slice(0, 300)}` : ""}. Kiểm tra cửa sổ chay-server.bat trên máy AD.`,
    );
  }
  const blob = await response.blob();
  if (!blob.size) throw new Error("Máy chủ OmniVoice trả về audio rỗng. Thử lại với câu ngắn hơn hoặc ghi âm mẫu rõ hơn.");
  onProgress?.({ progress: 100 });
  return new Blob([blob], { type: "audio/wav" });
}
