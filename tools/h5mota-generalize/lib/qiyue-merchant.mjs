// 从 floors.events 里解析“商人”事件（形如 6,14 的老人）：
//   choices: [黄钥匙2金币, 蓝钥匙4金币, 红钥匙6金币, 200HP5金币, 离开]
//   每个选项 = { if status:money>=N, true:[addValue money -N, addValue item:X +1 | setValue hp +HP] }
// 解析成 { loc, key, options: [{ label, price, gain: {kind:"item"|"hp", id, amount} }] }。
//
// 为什么值得单独建模：这项在 review（2026-11-28）里被点名为漏模——商人就在开局 (6,14) 的左边，
// 2 金换黄钥匙（会 +1 计数，因为拿钥匙触发 afterGetItem），5 金换 200 HP（不计数）。

export function parseMerchants(floor) {
  const merchants = {};
  for (const [loc, raw] of Object.entries(floor.events || {})) {
    const ev = Array.isArray(raw) ? raw[0] : raw;
    if (!ev || ev.type !== "choices") continue;
    const choices = ev.choices || [];
    const options = [];
    const exitOption = choices.findIndex((ch) => ch.action?.some((a) => a.type === "exit"));
    for (const [option, ch] of choices.entries()) {
      const label = String(ch.text || "").trim();
      const action = ch.action || [];
      const guard = action.find((a) => a.type === "if");
      if (!guard) continue;                                  // “离开”这类没有 if，跳过
      const cond = String(guard.condition || "");
      const priceMatch = cond.match(/money\s*>=\s*(\d+)/);
      if (!priceMatch) continue;
      const price = Number(priceMatch[1]);
      const trues = Array.isArray(guard.true) ? guard.true : [];
      const itemAdd = trues.find((a) => a.type === "addValue" && /^item:/.test(String(a.name)));
      const hpSet = trues.find((a) => a.type === "setValue" && /status:hp/.test(String(a.name)));
      let gain = null;
      if (itemAdd) {
        gain = { kind: "item", id: String(itemAdd.name).replace(/^item:/, ""), amount: Number(itemAdd.value) || 1 };
      } else if (hpSet) {
        const v = String(hpSet.value).match(/\+\s*(\d+)/);
        gain = { kind: "hp", id: null, amount: v ? Number(v[1]) : 0 };
      }
      if (!gain) continue;
      options.push({ option, label, price, gain });
    }
    if (options.length && exitOption >= 0) merchants[loc] = { loc, options, exitOption };
  }
  return merchants;
}
