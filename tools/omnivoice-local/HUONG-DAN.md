# OmniVoice local cho Timeline Studio — nhân bản giọng

OmniVoice (k2-fsa/OmniVoice) nhân bản giọng từ đoạn ghi âm mẫu ngắn.
Chạy hoàn toàn trên máy AD, ghi âm mẫu không gửi ra ngoài.
Tách riêng với gói VieNeu: VieNeu cổng 8000 (6 giọng Việt sẵn),
OmniVoice cổng 8001 (giọng mẫu của AD). Chạy cái nào tùy AD, chạy cả hai cũng được.

## Giấy phép

- Mã nguồn OmniVoice: Apache-2.0.
- Trọng số model k2-fsa/OmniVoice: **CC-BY-NC — phi thương mại** (do dữ liệu huấn luyện).
  Dùng cá nhân/thử nghiệm được; đăng video kiếm tiền cần cân nhắc giấy phép này.
- Chỉ dùng giọng mẫu mà AD có quyền dùng, không mạo danh người khác.

## Cài đặt (1 lần, để ổ D)

1. Giải nén gói này vào ổ D, ví dụ `D:\timeline-omnivoice-local`.
2. Cần Python 3.12 đã cài trên máy.
3. Bấm đúp `cai-dat.bat`. Môi trường, thư viện và model đều nằm trong thư mục này ở ổ D, không ghi ổ C.
   Máy AD dùng card AMD nên bản cài dùng PyTorch CPU: tạo giọng chậm hơn GPU NVIDIA, câu dài chờ lâu hơn.

## Dùng hằng ngày

1. Bấm đúp `chay-server.bat`, giữ cửa sổ mở. Máy chủ nghe tại `http://localhost:8001`.
   Lần tạo giọng đầu tiên sẽ tải model về `hf-cache` trong thư mục này, chờ vài phút.
2. Mở Timeline Studio, vào panel giọng đọc, lọc Tiếng Việt, chọn **OmniVoice nhân bản**.
3. Chọn ghi âm mẫu 3-10 giây (wav/mp3), cùng ngôn ngữ với chữ cần đọc;
   mẫu dài hơn làm chậm và có thể giảm chất lượng nhân bản.
4. Nhập chữ mẫu đúng nội dung nói trong ghi âm mẫu (để trống thì máy tự nhận dạng, chậm và dễ sai hơn).
5. Nhập chữ cần đọc, bấm Kiểm tra kết nối nếu muốn, rồi bấm Tạo giọng:
   nghe thử hiện ra và audio tự chèn vào dòng thời gian. Thanh tốc độ dùng được với OmniVoice.

## Đổi model tiếng Việt (tùy chọn)

Mặc định dùng model gốc `k2-fsa/OmniVoice` (600+ ngôn ngữ, có tiếng Việt).
Có bản tinh chỉnh tiếng Việt cộng đồng, ví dụ `splendor1811/omnivoice-vietnamese`.
Muốn thử: đặt biến môi trường `OMNIVOICE_MODEL=splendor1811/omnivoice-vietnamese`
trước khi chạy `server.py`. MiA chưa kiểm chất lượng bản này trên máy AD.

## Lỗi thường gặp

- Timeline báo chưa kết nối được máy chủ OmniVoice: chưa mở `chay-server.bat`,
  hoặc địa chỉ trong panel không phải `http://localhost:8001`.
- Tạo giọng rất lâu: máy chạy CPU, rút ngắn câu, mẫu 3-10 giây, chờ model nạp xong lần đầu.
- Giọng nhân bản lệch: mẫu ồn, nhiều người nói, hoặc chữ mẫu không khớp ghi âm mẫu.
