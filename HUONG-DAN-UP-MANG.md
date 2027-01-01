# Hướng dẫn đưa web truyện lên mạng miễn phí 100% (không bao giờ mất truyện)

Web của bạn đã được nâng cấp để tự động lưu truyện và ảnh lên **Supabase (miễn phí)**, và chạy trên **Render (miễn phí)** với tên miền đẹp do bạn tự chọn (ví dụ `https://camankhongmuonxoayminh.onrender.com`).

---

## Bước 1: Tạo kho lưu trữ miễn phí trên Supabase (chỉ làm 1 lần, 3 phút)
1. Vào **https://supabase.com** → bấm **Start your project** → đăng nhập bằng Google/GitHub.
2. Bấm **New project**, đặt tên (VD `novel-web`), đặt mật khẩu database bất kỳ, chọn Region gần nhất (VD `Singapore`) → bấm **Create new project** (chờ ~1 phút).
3. Vào menu bên trái **SQL Editor** → bấm **New query** → mở file `supabase-schema.sql` trong thư mục này, copy toàn bộ dán vào → bấm **Run** (hiện `Success` là xong).
4. Vào menu bên trái **Project Settings** (biểu tượng bánh răng) → **API**:
   - Copy **Project URL** (dạng `https://xxxx.supabase.co`)
   - Copy **service_role** key (bấm *Reveal* để hiện).

---

## Bước 2: Đưa thư mục `novel-web` lên GitHub (2 phút)
1. Vào **https://github.com** → đăng nhập → bấm dấu **`+`** góc trên phải → **New repository**.
2. Đặt tên repo (VD `novel-web`) → bấm **Create repository**.
3. Bấm dòng **uploading an existing file** → kéo toàn bộ các file & thư mục trong `novel-web` (`server.js`, `package.json`, `render.yaml`, `lib/`, `public/`) thả vào → bấm **Commit changes**.

---

## Bước 3: Bật web công khai & chọn tên miền trên Render (2 phút)
1. Vào **https://render.com** → đăng nhập bằng GitHub.
2. Bấm **New +** → chọn **Web Service** → chọn repo `novel-web` vừa tạo.
3. Ở ô **Name**, nhập tên miền bạn thích (ví dụ `camankhongmuonxoayminh` → link web sẽ là `https://camankhongmuonxoayminh.onrender.com`).
4. Chọn gói **Free**, **Start Command** điền `node server.js`.
5. Kéo xuống mục **Environment Variables**, bấm **Add Environment Variable** thêm 2 dòng từ Bước 1:
   - `SUPABASE_URL` = *(dán Project URL của bạn)*
   - `SUPABASE_SERVICE_ROLE_KEY` = *(dán service_role key của bạn)*
6. Bấm **Deploy Web Service** → đợi ~1 phút là có link công khai cho mọi người vào đọc!

---

## Muốn gắn tên miền riêng (`.com`, `.net`, `.vn`) sau này?
Trong Render → chọn Web Service của bạn → **Settings** → **Custom Domains** → nhập tên miền bạn mua rồi trỏ DNS theo hướng dẫn là xong (miễn phí SSL HTTPS).
