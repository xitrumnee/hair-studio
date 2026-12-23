// auth/config.js
window.ATELIER_CONFIG = {
  // Lấy tại: Supabase Dashboard -> Project Settings -> API
  SUPABASE_URL: "https://votciitgsvncslixtznu.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_MadPHvDy3jgD8jTvjTsckg_HNiwznml",
  GOOGLE_CLIENT_ID: "433047498401-4iu9rtn8mtgu6hthra4t3ch2ctk58peq.apps.googleusercontent.com",

  // Đường dẫn trang chính và trang tài khoản (hoạt động cả local & GitHub Pages)
  STUDIO_PAGE: "./index.html",
  ACCOUNT_PAGE: "./account.html",

  // Giới hạn tải ảnh phía client (khớp với bucket Supabase)
  MAX_AVATAR_BYTES: 2 * 1024 * 1024,      // 2MB
  MAX_HISTORY_IMAGE_BYTES: 5 * 1024 * 1024, // 5MB
  ALLOWED_IMAGE_TYPES: ["image/jpeg", "image/png", "image/webp"],

  // Thời hạn Signed URL cho ảnh private trong lịch sử (giây)
  SIGNED_URL_TTL: 3600,
};
