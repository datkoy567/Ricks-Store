// Cloudflare Worker (miễn phí): thanh toán Stripe (Visa) + giao file IPA sau khi trả tiền.
// Biến môi trường: STRIPE_KEY, GH_TOKEN (đọc repo IPA riêng tư), SITE (vd https://tenban.github.io/store),
//                  DATA (vd https://raw.githubusercontent.com/datkoy567/Ricks-Store/main),
//                  IPA_REPO (vd tenban/ipa-private), IPA_TAG (vd ipa)
const J = (u, o) => fetch(u, o).then(r => r.json());
export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    const find = async id => (await J((env.DATA || env.SITE) + "/apps.json?x=" + Date.now())).find(a => a.id === id);
    const sk = { Authorization: "Bearer " + env.STRIPE_KEY };

    if (u.pathname === "/checkout") {
      const a = await find(u.searchParams.get("app"));
      if (!a) return new Response("Không tìm thấy app", { status: 404 });
      if (!(a.price > 0)) return Response.redirect(`${u.origin}/download?app=${a.id}`, 303);
      const s = await J("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST", headers: sk,
        body: new URLSearchParams({
          mode: "payment",
          "line_items[0][quantity]": "1",
          "line_items[0][price_data][currency]": "usd",
          "line_items[0][price_data][unit_amount]": Math.round(a.price * 100),
          "line_items[0][price_data][product_data][name]": a.name,
          "metadata[app]": a.id,
          success_url: u.origin + "/download?s={CHECKOUT_SESSION_ID}",
          cancel_url: env.SITE + "/#" + a.id,
        }),
      });
      return Response.redirect(s.url, 303);
    }

    if (u.pathname === "/download") {
      const sid = u.searchParams.get("s");
      let id = u.searchParams.get("app");
      if (sid) {
        const s = await J("https://api.stripe.com/v1/checkout/sessions/" + sid, { headers: sk });
        if (s.payment_status !== "paid") return new Response("Chưa thanh toán", { status: 402 });
        id = s.metadata.app;
      }
      const a = await find(id);
      if (!a || (!sid && a.price > 0)) return new Response("Không có quyền tải", { status: 403 });
      const gh = { Authorization: "token " + env.GH_TOKEN, "User-Agent": "store" };
      const rel = await J(`https://api.github.com/repos/${env.IPA_REPO}/releases/tags/${env.IPA_TAG}`, { headers: gh });
      const f = (rel.assets || []).find(x => x.name === a.ipa);
      if (!f) return new Response("Chưa có file IPA", { status: 404 });
      const r = await fetch(f.url, { headers: { ...gh, Accept: "application/octet-stream" }, redirect: "manual" });
      return Response.redirect(r.headers.get("location"), 302); // link tải tạm thời, tự hết hạn
    }
    return new Response("OK");
  },
};
