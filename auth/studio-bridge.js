// auth/studio-bridge.js
(function () {
  const cfg = window.ATELIER_CONFIG || {};
  let supabaseClient = null;

  function initClient() {
    if (!supabaseClient && window.supabase && cfg.SUPABASE_URL && !cfg.SUPABASE_URL.includes("YOUR_PROJECT_REF")) {
      supabaseClient = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
        auth: {
          flowType: "pkce",
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: true,
        },
      });
    }
    return supabaseClient;
  }

  async function dataUrlToBlob(input) {
    if (input instanceof Blob) return input;
    const res = await fetch(input);
    return await res.blob();
  }

  async function compressImageBlob(blob, maxWidth = 1024, quality = 0.82) {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = URL.createObjectURL(blob);
    });

    const scale = Math.min(1, maxWidth / img.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(img.src);

    return await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  }

  window.AtelierAuth = {
    async getSession() {
      const sb = initClient();
      if (!sb) return null;
      const { data } = await sb.auth.getSession();
      return data?.session || null;
    },

    // Gọi hàm này sau khi hoàn thành một lần thử tóc trong index.html
    async saveTryOn({ hairstyleId, hairstyleName, originalImage, resultImage = null, customizationData = {} }) {
      const sb = initClient();
      if (!sb) throw new Error("Chưa cấu hình Supabase.");
      const { data: sessionData } = await sb.auth.getSession();
      const user = sessionData?.session?.user;
      if (!user) throw new Error("Bạn cần đăng nhập để lưu lịch sử thử tóc.");

      const recordId = crypto.randomUUID();
      const origBlob = await compressImageBlob(await dataUrlToBlob(originalImage));
      const origPath = `${user.id}/${recordId}/original.jpg`;

      const { error: upOrigErr } = await sb.storage
        .from("hair-history")
        .upload(origPath, origBlob, { contentType: "image/jpeg", upsert: false });
      if (upOrigErr) throw upOrigErr;

      let resPath = null;
      if (resultImage) {
        const resBlob = await compressImageBlob(await dataUrlToBlob(resultImage));
        resPath = `${user.id}/${recordId}/result.jpg`;
        const { error: upResErr } = await sb.storage
          .from("hair-history")
          .upload(resPath, resBlob, { contentType: "image/jpeg", upsert: false });
        if (upResErr) throw upResErr;
      }

      const { data, error } = await sb.rpc("record_hair_tryon", {
        p_hairstyle_id: String(hairstyleId),
        p_hairstyle_name: String(hairstyleName),
        p_original_image_url: origPath,
        p_result_image_url: resPath,
        p_customization_data: customizationData || {},
        p_status: "completed",
      });

      if (error) {
        await sb.storage.from("hair-history").remove([origPath, resPath].filter(Boolean));
        throw error;
      }
      return data;
    },

    // Đọc dữ liệu cần khôi phục khi người dùng bấm "Try Again" từ trang History
    async loadTryAgainPayload() {
      const params = new URLSearchParams(window.location.search);
      const historyId = params.get("try_again");
      if (!historyId) return null;

      const sb = initClient();
      if (!sb) return null;
      const { data: row, error } = await sb
        .from("hair_tryon_history")
        .select("*")
        .eq("id", historyId)
        .single();
      if (error || !row) return null;

      const { data: signed } = await sb.storage
        .from("hair-history")
        .createSignedUrl(row.original_image_url, cfg.SIGNED_URL_TTL || 3600);

      return {
        historyId: row.id,
        hairstyleId: row.hairstyle_id,
        hairstyleName: row.hairstyle_name,
        originalImageUrl: signed?.signedUrl || null,
        customizationData: row.customization_data || {},
      };
    },
  };

  // Gắn nút nổi truy cập Tài khoản vào index.html mà không đụng layout gốc
  async function mountAccountButton() {
    if (document.getElementById("atelier-account-pill")) return;
    const btn = document.createElement("a");
    btn.id = "atelier-account-pill";
    btn.href = `${cfg.ACCOUNT_PAGE || "./account.html"}#login`;
    btn.textContent = "Đăng nhập";
    Object.assign(btn.style, {
      position: "fixed",
      top: "14px",
      right: "14px",
      zIndex: "9999",
      padding: "8px 14px",
      borderRadius: "999px",
      background: "#12161f",
      color: "#d4a853",
      border: "1px solid #d4a85366",
      fontFamily: "system-ui, sans-serif",
      fontSize: "13px",
      fontWeight: "600",
      textDecoration: "none",
      boxShadow: "0 6px 20px rgba(0,0,0,0.35)",
    });

    const session = await window.AtelierAuth.getSession();
    if (session?.user) {
      btn.href = `${cfg.ACCOUNT_PAGE || "./account.html"}#dashboard`;
      btn.textContent = "Tài khoản";
    }
    document.body.appendChild(btn);

    const payload = await window.AtelierAuth.loadTryAgainPayload();
    if (payload) {
      window.dispatchEvent(new CustomEvent("atelier:try-again", { detail: payload }));
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountAccountButton);
  } else {
    mountAccountButton();
  }
})();
