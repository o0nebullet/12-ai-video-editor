# Máy chủ VieNeu-TTS local cho Timeline Studio

Giọng đọc tiếng Việt VieNeu-TTS v3 Turbo chạy ngay trên máy AD, bản web Timeline Studio gọi vào máy này. Chữ AD nhập không gửi ra máy chủ ngoài.

- Giấy phép VieNeu-TTS: **Apache-2.0**, tác giả Phạm Nguyễn Ngọc Bảo (pnnbao97), nguồn https://github.com/pnnbao97/VieNeu-TTS
- OmniVoice để giai đoạn sau, bản đầu chỉ VieNeu.

## Cài đặt (1 lần, để ổ D)

1. Giải nén gói này vào ổ D, ví dụ `D:\timeline-vieneu-local\`.
2. Cần Python 3.12 trên máy. Chưa có thì cài từ python.org, chọn ổ D nếu trình cài cho chọn.
3. Bấm đúp `cai-dat.bat`, chờ cài xong. Môi trường Python, bộ nhớ đệm tải model đều nằm trong thư mục này ở ổ D, không ghi ổ C.
4. Lần chạy đầu máy chủ tải model VieNeu về thư mục `hf-cache` trong gói, cần internet và chờ vài phút tùy mạng.

## Dùng hằng ngày

1. Bấm đúp `chay-server.bat`, giữ cửa sổ mở. Máy chủ nghe tại `http://localhost:8000`.
2. Mở Timeline Studio, vào mục giọng đọc, lọc **Tiếng Việt**, chọn 1 giọng VieNeu (Minh Quân, Trúc Ly, Phạm Tuyên, Ngọc Trân, Thục Đoan, Minh Triết).
3. Bấm **Kiểm tra kết nối** để chắc máy chủ đã mở.
4. Nhập chữ, bấm **Tạo giọng**: audio nghe thử hiện ra và tự chèn vào dòng thời gian.
5. Xong việc đóng cửa sổ `chay-server.bat` là tắt máy chủ.

## Lỗi thường gặp

- Web báo chưa kết nối được: chưa mở `chay-server.bat`, hoặc địa chỉ máy chủ trong panel khác `http://localhost:8000`.
- Cổng 8000 bị chương trình khác chiếm: đóng chương trình đó, hoặc đổi cổng bằng biến môi trường `VIENEU_PORT` rồi sửa địa chỉ trong panel cho khớp.
- CPU cũ không có VNNI: bản này dùng fp32 mặc định nên vẫn chạy, chỉ chậm hơn; câu dài chờ lâu hơn.
- VieNeu v3 chưa hỗ trợ chỉnh tốc độ, thanh tốc độ bị khóa khi chọn giọng VieNeu.
