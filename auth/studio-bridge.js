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

  function injectPillStyle() {
    if (document.getElementById("atelier-account-pill-style")) return;
    const style = document.createElement("style");
    style.id = "atelier-account-pill-style";
    style.textContent = `
      #atelier-account-pill {
        position: fixed;
        top: 12px;
        right: 16px;
        z-index: 9999;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 32px;
        padding: 0 14px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.58);
        backdrop-filter: blur(22px) saturate(165%);
        -webkit-backdrop-filter: blur(22px) saturate(165%);
        color: #14171c;
        border: 1px solid rgba(255, 255, 255, 0.78);
        box-shadow:
          0 4px 16px rgba(31, 41, 55, 0.08),
          inset 0 1px 0 rgba(255, 255, 255, 0.9);
        font-family: "Be Vietnam Pro", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        font-size: 12px;
        font-weight: 500;
        text-decoration: none;
        transition: background-color 150ms cubic-bezier(0.22, 1, 0.36, 1),
                    border-color 150ms cubic-bezier(0.22, 1, 0.36, 1),
                    color 150ms cubic-bezier(0.22, 1, 0.36, 1),
                    transform 100ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      #atelier-account-pill:hover {
        background: rgba(255, 255, 255, 0.82);
        border-color: rgba(180, 71, 26, 0.38);
        color: #963711;
      }
      #atelier-account-pill:active {
        transform: scale(0.97);
      }
      #atelier-account-pill .pill-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #b4471a;
        flex-shrink: 0;
      }
      #atelier-account-pill.is-authed .pill-dot {
        background: #1f7a4c;
      }
    `;
    document.head.appendChild(style);
  }

  // Gắn nút nổi truy cập Tài khoản vào index.html đồng bộ theme Liquid Glass
  async function mountAccountButton() {
    if (document.getElementById("atelier-account-pill")) return;
    injectPillStyle();

    const btn = document.createElement("a");
    btn.id = "atelier-account-pill";
    btn.href = `${cfg.ACCOUNT_PAGE || "./account.html"}#login`;
    btn.innerHTML = `<span class="pill-dot" aria-hidden="true"></span><span>Đăng nhập</span>`;

    const session = await window.AtelierAuth.getSession();
    if (session?.user) {
      btn.href = `${cfg.ACCOUNT_PAGE || "./account.html"}#dashboard`;
      btn.classList.add("is-authed");
      btn.innerHTML = `<span class="pill-dot" aria-hidden="true"></span><span>Tài khoản</span>`;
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
