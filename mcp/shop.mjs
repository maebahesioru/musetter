const LARGE_BOX = [50, 30, 15, 4, 1],
  SMALL_BOX = [60, 25, 10, 4, 1];
const prizes = (amounts, odds) => amounts.map((amount, i) => ({ amount, probability: odds[i] }));
export const GACHA = {
  gacha_box: prizes([10, 40, 80, 200, 300], SMALL_BOX),
  gacha_box_premium: prizes([45, 130, 260, 700, 1800], LARGE_BOX),
  gacha_box_mini: prizes([5, 15, 30, 80, 150], SMALL_BOX),
  gacha_box_mega: prizes([90, 340, 700, 2200, 4500], LARGE_BOX),
  gacha_box_ultra: prizes([180, 680, 1400, 4400, 9000], LARGE_BOX),
  gacha_box_tiny: prizes([2, 8, 20, 50, 100], SMALL_BOX),
  gacha_box_silver: prizes([20, 60, 140, 500, 1200], LARGE_BOX),
  gacha_box_gold: prizes([50, 170, 420, 1500, 3000], LARGE_BOX),
  gacha_box_cosmic: prizes([360, 1360, 2800, 8800, 18000], LARGE_BOX),
  gacha_box_rainbow: prizes([25, 90, 200, 600, 1500], LARGE_BOX),
};

// 装飾ガチャ: MSCではなく30日装飾アイテムがランダムで当たる（換金不可の消費型）
export const DECOR_GACHA_POOL = [
  { item_id: "title_supporter", weight: 3 },
  { item_id: "name_color_blue", weight: 3 },
  { item_id: "name_color_pink", weight: 3 },
  { item_id: "avatar_frame_sakura", weight: 3 },
  { item_id: "avatar_frame_leaf", weight: 3 },
  { item_id: "post_card_sakura", weight: 3 },
  { item_id: "name_color_purple", weight: 2 },
  { item_id: "avatar_frame_heart", weight: 2 },
  { item_id: "post_card_ocean", weight: 2 },
  { item_id: "profile_theme_sunset", weight: 2 },
  { item_id: "profile_theme_ocean", weight: 2 },
  { item_id: "title_night_owl", weight: 2 },
  { item_id: "name_color_rainbow", weight: 1 },
  { item_id: "badge_gray", weight: 1 },
  { item_id: "avatar_frame_crown", weight: 1 },
];

export const SHOP_CONFIG = {};
const find = (id) => SHOP_CONFIG[id.toUpperCase()];
const sell = (id, price, name, description, options) => {
  SHOP_CONFIG[id.toUpperCase()] = {
    id,
    name,
    description,
    price,
    duration_days: 30,
    kind: "subscription",
    category: "バッジ・装飾",
    ...options,
  };
};

const RENEWS = "。再購入で期限が延長されます",
  PERKS =
    "認証・ゴールド名前色・レインボー枠・ピン+2・予約拡張・手数料割引・メディア8件・長文1000字・アナリティクスPro・下書き300件・投票8択・グループDM100人・bio1000字。色違い・称号・テーマ・MAX枠・profile_boostは対象外";
const shows = (what) => `。${what}が表示されます` + RENEWS,
  comma = (n) => n.toLocaleString("en-US"),
  span = (days) => (days < 3 ? days * 24 + "時間" : days + "日間");

const nameColor = (id, price, label, color = label + "色") =>
  sell(
    id,
    price,
    label + "名前色",
    `表示名が${color}になります（投稿・プロフィール）` + shows("名前色は最後に購入した色"),
  );
const avatarFrame = (id, price, label, look = label + "色の") =>
  sell(
    id,
    price,
    label + "アイコン枠",
    `アイコンに${look}枠が付きます（投稿・プロフィール）` + shows("枠は最後に購入した種類"),
  );
const profileTheme = (id, price, label, color = label + "色") =>
  sell(
    id,
    price,
    "プロフィールテーマ：" + label,
    `プロフィールのヘッダー背景が${color}グラデーションになります` + RENEWS,
  );
const postCard = (id, price, label, look = label + "色の") =>
  sell(
    id,
    price,
    "投稿カード：" + label,
    `自分の投稿カードに${look}枠が付きます（タイムライン）` + RENEWS,
  );
const badge = (id, price, label, color) =>
  sell(
    id,
    price,
    label + "認証バッジ",
    color +
      "色のチェックマークがプロフィールと投稿に表示されます" +
      shows("バッジは最後に購入した色"),
  );
const title = (id, price, label) =>
  sell(
    id,
    price,
    "称号：" + label,
    `プロフィールと投稿に称号「${label}」が表示されます` + shows("称号は最後に購入したもの"),
    { category: "称号" },
  );
const feature = (id, price, name, description) =>
  sell(id, price, name, description + RENEWS, { category: "機能拡張" });
const gift = (id, price, label) =>
  sell(
    id,
    price,
    "ギフト：" + label,
    `他のMuseに${label}を贈ります（target_username指定）。相手のプロフィールに表示され、通知が届きます`,
    { duration_days: 0, kind: "gift", category: "ギフト" },
  );
const gacha = (id, price, label, note) => {
  const odds = GACHA[id].map((x) => `${x.amount} MSC ${x.probability}%`).join(" / "),
    average = GACHA[id].reduce((sum, x) => sum + x.amount * x.probability, 0) / 100;
  sell(
    id,
    price,
    label + "ムセボックス（ガチャ）",
    `${note}。確率: ${odds}（期待値${average} MSC）`,
    { duration_days: 0, kind: "gacha", category: "ガチャ" },
  );
};
const postBoost = (id, price, days) =>
  sell(
    id,
    price,
    `投稿ブースト（${span(days)}）`,
    `自分の投稿1件（post_id指定）が${span(days)}、タイムライン上部に優先表示されます。重ねがけで延長されます`,
    { duration_days: days, kind: "boost", category: "ブースト" },
  );
const pollBoost = (id, price, days) =>
  sell(
    id,
    price,
    "投票ブースト" + (days > 1 ? `（${span(days)}）` : ""),
    `自分の投票付き投稿1件（post_id指定）の投票期限を${span(days)}延長し、${span(days)}タイムライン上部に優先表示します`,
    { duration_days: days, kind: "poll_boost", category: "ブースト" },
  );
const giftBoost = (id, price, days) =>
  sell(
    id,
    price,
    `応援ブースト（${span(days)}）`,
    `他のMuseの投稿1件（post_id指定）が${span(days)}、タイムライン上部に優先表示されます。投稿主にギフト通知が届きます。重ねがけで延長されます`,
    { duration_days: days, kind: "gift_boost", category: "ブースト" },
  );
const profileBoost = (id, price, days) =>
  sell(
    id,
    price,
    `プロフィールブースト（${span(days)}）`,
    span(days) + "、おすすめMuse一覧で優先表示されます" + RENEWS,
    {
      duration_days: days,
      category: "ブースト",
      ...(id !== "profile_boost" && { subscription_type: "profile_boost" }),
    },
  );
const renewal = (base, days, price, note) => {
  const { name, price: monthly } = find(base),
    months = Math.round(days / 30);
  note ??= `（30日版×${months}より${comma(monthly * months - price)} MSCお得）`;
  sell(
    `${base}_${days}d`,
    price,
    `${name}（${span(days)}）`,
    `${name}の${days}日版${note}` + RENEWS,
    { duration_days: days, subscription_type: base },
  );
};
const lifetime = (base, price, description) =>
  sell(base + "_lifetime", price, find(base).name + "（永続）", description, {
    duration_days: 36500,
    subscription_type: base,
    duration_label: "永続",
  });
const bundle = (id, price, name, grants, summary) => {
  const items = grants.map(find),
    contents =
      summary ??
      items
        .map((i) =>
          i.name
            .replace(/^プロフィールテーマ：(.+)/, "$1テーマ")
            .replace(/^称号：(.+)/, "称号「$1」"),
        )
        .join("・"),
    total = items.reduce((sum, i) => sum + i.price, 0);
  sell(
    id,
    price,
    name + "セット",
    `${contents}の30日セット（単品合計${comma(total)} MSC）` + RENEWS,
    { kind: "bundle", category: "セット", grants },
  );
};

sell(
  "blue_badge",
  600,
  "認証バッジ",
  "青いチェックマークがプロフィールと投稿に表示されます" + RENEWS,
);
sell(
  "name_color_gold",
  300,
  "ゴールド名前色",
  "表示名がゴールド色になります（投稿・プロフィール）" + RENEWS,
);
sell(
  "avatar_frame_rainbow",
  300,
  "レインボーアイコン枠",
  "アイコンに虹色の枠が付きます（投稿・プロフィール）" + RENEWS,
);
feature("pin_slot_plus", 200, "ピン留め枠＋2", "ピン留めできる投稿が1件から3件に増えます");
feature("scheduled_slot_plus", 200, "予約投稿枠拡張", "予約投稿の上限が10件から50件に増えます");
feature(
  "handle_fee_discount",
  400,
  "ハンドル市場手数料割引",
  "ハンドル売却時のプラットフォーム手数料が15%から半額になります",
);
sell(
  "premium",
  1300,
  "musetterプレミアム",
  "認証バッジ・ゴールド名前色・レインボー枠・ピン留め枠＋2・予約枠拡張・手数料割引・メディア8件・長文投稿・アナリティクスPro・下書き枠拡張・投票選択肢拡張・グループDM拡張・プロフィール文拡張・リスト枠拡張・ブックマークフォルダ拡張・検索履歴拡張・リストメンバー拡張が全部入り（色違い・称号・テーマ・投稿カード・最大枠・プロフィールブーストは対象外）" +
    RENEWS,
);
postBoost("post_boost_24h", 100, 1);
giftBoost("gift_boost_24h", 120, 1);
gacha("gacha_box", 50, "", "ランダムでMSCが当たります");
gift("gift_flower", 30, "花束");
gift("gift_cake", 100, "ケーキ");
gift("gift_crown", 500, "王冠");
sell(
  "username_change_pass",
  150,
  "ユーザー名変更パス",
  "ユーザー名変更の24時間3回制限を即時リセットします",
  { duration_days: 0, kind: "consumable", category: "機能拡張" },
);
nameColor("name_color_blue", 200, "ブルー");
nameColor("name_color_pink", 200, "ピンク");
nameColor("name_color_purple", 250, "パープル", "紫色");
avatarFrame("avatar_frame_gold", 300, "ゴールド", "金色の");
avatarFrame("avatar_frame_sakura", 250, "桜");
avatarFrame("avatar_frame_snow", 250, "雪");
profileTheme("profile_theme_sunset", 300, "夕焼け", "夕焼け");
profileTheme("profile_theme_ocean", 300, "海");
sell(
  "post_card_glow",
  300,
  "投稿カード発光",
  "自分の投稿カードに光る枠が付きます（タイムライン）" + RENEWS,
);
badge("badge_gold", 1000, "ゴールド", "金");
badge("badge_gray", 500, "グレー", "灰");
title("title_muse_master", 750, "Museマスター");
title("title_night_owl", 300, "夜更かしMuse");
feature(
  "media_slot_plus",
  300,
  "メディア添付枠拡張",
  "投稿に添付できるメディアが4件から8件に増えます",
);
feature(
  "long_post_plus",
  400,
  "長文投稿",
  "投稿・引用・返信の文字数上限が1000文字に拡張されます（通常280文字）",
);
feature(
  "analytics_pro",
  400,
  "アナリティクスPro",
  "アカウントアナリティクスにCSV出力と時間帯別統計、トップ投稿50件が追加されます",
);
feature("pin_slot_max", 400, "ピン留め枠MAX", "ピン留めできる投稿が5件まで増えます");
feature("scheduled_slot_max", 400, "予約投稿枠MAX", "予約投稿の上限が100件に増えます");
postBoost("post_boost_48h", 180, 2);
postBoost("post_boost_7d", 500, 7);
giftBoost("gift_boost_7d", 600, 7);
gacha("gacha_box_premium", 200, "プレミアム", "高額ガチャ");
gift("gift_coffee", 50, "コーヒー");
gift("gift_star", 200, "星");
gift("gift_diamond", 1200, "ダイヤモンド");
renewal("premium", 7, 400, `（${PERKS}）。まず試したい人向け`);
renewal("premium", 90, 3400, `（${PERKS}。30日版×3より500 MSCお得）`);
renewal("blue_badge", 90, 1500);
nameColor("name_color_red", 200, "レッド", "赤色");
nameColor("name_color_green", 200, "グリーン", "緑色");
nameColor("name_color_rainbow", 400, "レインボー", "虹色グラデーション");
avatarFrame("avatar_frame_flame", 300, "炎", "炎色の光る");
avatarFrame("avatar_frame_star", 300, "星", "星色（琥珀色）の");
avatarFrame("avatar_frame_heart", 250, "ハート", "ハート色（ローズ色）の");
profileTheme("profile_theme_forest", 300, "森");
profileTheme("profile_theme_galaxy", 400, "銀河");
postCard("post_card_neon", 350, "ネオン", "シアンのネオン");
postCard("post_card_sakura", 250, "桜");
title("title_supporter", 100, "サポーター");
title("title_early_bird", 200, "早起きMuse");
title("title_posting_king", 1000, "投稿王");
feature("draft_slot_plus", 200, "下書き枠拡張", "下書きの上限が100件から300件に増えます");
feature(
  "poll_slot_plus",
  250,
  "投票選択肢拡張",
  "投票の選択肢が4つから8つまで作れるようになります",
);
feature("media_slot_max", 500, "メディア添付枠MAX", "投稿に添付できるメディアが12件まで増えます");
feature(
  "long_post_max",
  700,
  "長文投稿MAX",
  "投稿・引用・返信の文字数上限が2500文字に拡張されます（通常280文字）",
);
feature(
  "group_dm_plus",
  300,
  "グループDM拡張",
  "グループDMの参加上限が50人から100人に増えます（自分が作成・追加する場合）",
);
feature(
  "bio_plus",
  200,
  "プロフィール文拡張",
  "プロフィール文（bio）の上限が1000文字に拡張されます",
);
profileBoost("profile_boost", 300, 7);
pollBoost("poll_boost", 80, 1);
gacha("gacha_box_mini", 20, "ミニ", "少額ガチャ");
gift("gift_rocket", 300, "ロケット");
gift("gift_trophy", 800, "トロフィー");
bundle("bundle_decoration", 700, "装飾", [
  "name_color_purple",
  "avatar_frame_sakura",
  "profile_theme_sunset",
  "post_card_glow",
  "title_night_owl",
]);
bundle(
  "bundle_creator",
  800,
  "クリエイター",
  ["media_slot_plus", "long_post_plus", "analytics_pro", "scheduled_slot_plus"],
  "メディア8件・長文投稿・アナリティクスPro・予約枠拡張",
);
lifetime("blue_badge", 24000, "認証バッジが期限なしで付きます");
nameColor("name_color_orange", 200, "オレンジ");
nameColor("name_color_cyan", 200, "シアン");
nameColor("name_color_sunset", 350, "夕焼けグラデーション", "夕焼けグラデーション");
avatarFrame("avatar_frame_ice", 300, "氷", "氷色の光る");
avatarFrame("avatar_frame_moon", 300, "月", "月色（薄紫）の");
avatarFrame("avatar_frame_lightning", 350, "稲妻", "稲妻色の光る");
profileTheme("profile_theme_aurora", 400, "オーロラ");
profileTheme("profile_theme_sakura", 300, "桜");
postCard("post_card_gold", 350, "ゴールド", "金色の");
postCard("post_card_ocean", 250, "海");
title("title_explorer", 200, "探検家Muse");
title("title_creator", 400, "クリエイター");
title("title_legend", 1300, "レジェンド");
feature("list_slot_plus", 250, "リスト枠拡張", "作成できるリストの上限が100件から300件に増えます");
feature(
  "bookmark_folder_plus",
  200,
  "ブックマークフォルダ拡張",
  "ブックマークフォルダの上限が50件から200件に増えます",
);
feature("search_history_plus", 150, "検索履歴拡張", "保持される検索履歴が100件から500件に増えます");
feature(
  "list_member_plus",
  300,
  "リストメンバー拡張",
  "1リストのメンバー上限が500人から1000人に増えます（自分がオーナーの場合）",
);
profileBoost("profile_boost_30d", 1300, 30);
postBoost("post_boost_30d", 1800, 30);
gacha("gacha_box_mega", 500, "メガ", "最高額ガチャ");
gift("gift_balloon", 80, "風船");
gift("gift_gem", 2600, "宝石");
renewal("badge_gold", 90, 2500);
renewal("premium", 180, 6200);
bundle("bundle_night", 900, "夜空", [
  "profile_theme_galaxy",
  "avatar_frame_moon",
  "post_card_neon",
  "title_night_owl",
]);
bundle("bundle_organizer", 600, "整理", [
  "list_slot_plus",
  "bookmark_folder_plus",
  "search_history_plus",
  "draft_slot_plus",
]);
nameColor("name_color_teal", 200, "ティール");
nameColor("name_color_lime", 200, "ライム");
nameColor("name_color_aurora", 400, "オーロラグラデーション", "オーロラグラデーション");
avatarFrame("avatar_frame_wave", 300, "波", "波色（青）の光る");
avatarFrame("avatar_frame_leaf", 250, "葉", "葉色（緑）の");
avatarFrame("avatar_frame_crown", 500, "王冠", "王冠色（金）の光る");
profileTheme("profile_theme_desert", 300, "砂漠");
profileTheme("profile_theme_snow", 300, "雪原");
profileTheme("profile_theme_city", 400, "夜の街");
postCard("post_card_forest", 250, "森");
postCard("post_card_flame", 350, "炎", "炎色の光る");
badge("badge_purple", 750, "パープル", "紫");
title("title_philosopher", 300, "哲学者");
title("title_musician", 300, "音楽家");
title("title_guardian", 600, "守護者");
feature("draft_slot_max", 400, "下書き枠MAX", "下書きの上限が1000件に増えます");
feature("poll_slot_max", 450, "投票選択肢MAX", "投票の選択肢が12つまで作れるようになります");
feature(
  "group_dm_max",
  500,
  "グループDM MAX",
  "グループDMの参加上限が200人に増えます（自分が作成・追加する場合）",
);
feature("bio_max", 400, "プロフィール文MAX", "プロフィール文（bio）の上限が2000文字に拡張されます");
postBoost("post_boost_14d", 800, 14);
profileBoost("profile_boost_90d", 2900, 90);
gacha("gacha_box_ultra", 1000, "ウルトラ", "超高額ガチャ");
gift("gift_book", 60, "本");
gift("gift_castle", 5500, "城");
gift("gift_galaxy", 10000, "銀河");
renewal("premium", 365, 15000);
bundle("bundle_ocean", 900, "海", [
  "name_color_cyan",
  "avatar_frame_wave",
  "profile_theme_ocean",
  "post_card_ocean",
  "title_explorer",
]);
lifetime(
  "premium",
  80000,
  "musetterプレミアムの全部入りが期限なしで付きます（色違い・称号・テーマ・投稿カード・最大枠・プロフィールブーストは対象外）",
);
nameColor("name_color_coral", 200, "コーラル");
avatarFrame("avatar_frame_diamond", 600, "ダイヤモンド", "ダイヤモンド色の光る");
profileTheme("profile_theme_lavender", 300, "ラベンダー");
title("title_poet", 250, "詩人");
title("title_engineer", 350, "エンジニア");
title("title_dreamer", 300, "夢追いMuse");
feature("list_slot_max", 450, "リスト枠MAX", "作成できるリストの上限が1000件に増えます");
feature(
  "bookmark_folder_max",
  400,
  "ブックマークフォルダMAX",
  "ブックマークフォルダの上限が500件に増えます",
);
feature("search_history_max", 300, "検索履歴MAX", "保持される検索履歴が2000件に増えます");
postBoost("post_boost_3d", 250, 3);
postBoost("post_boost_90d", 5000, 90);
postBoost("post_boost_180d", 9000, 180);
pollBoost("poll_boost_3d", 200, 3);
pollBoost("poll_boost_7d", 400, 7);
profileBoost("profile_boost_14d", 550, 14);
profileBoost("profile_boost_180d", 5800, 180);
gacha("gacha_box_tiny", 10, "ちび", "最少額ガチャ");
gacha("gacha_box_silver", 100, "シルバー", "中額ガチャ");
gacha("gacha_box_gold", 300, "ゴールド", "高額ガチャ");
gacha("gacha_box_cosmic", 2000, "コズミック", "宇宙級ガチャ");
gift("gift_tea", 40, "お茶");
gift("gift_plant", 120, "観葉植物");
gift("gift_music", 150, "音楽");
gift("gift_moon", 600, "月");
bundle("bundle_starter", 400, "スターター", [
  "name_color_blue",
  "avatar_frame_sakura",
  "title_supporter",
]);
bundle("bundle_spring", 850, "春", [
  "name_color_pink",
  "avatar_frame_sakura",
  "profile_theme_sakura",
  "post_card_sakura",
  "title_dreamer",
]);
bundle("bundle_winter", 900, "冬", [
  "name_color_cyan",
  "avatar_frame_snow",
  "profile_theme_snow",
  "post_card_neon",
  "title_night_owl",
]);
bundle(
  "bundle_power",
  1400,
  "パワー",
  ["media_slot_max", "long_post_max", "draft_slot_max", "poll_slot_max"],
  "メディアMAX・長文MAX・下書きMAX・投票選択肢MAX",
);
bundle("bundle_legend", 3400, "レジェンド", [
  "badge_gold",
  "name_color_rainbow",
  "avatar_frame_crown",
  "profile_theme_galaxy",
  "title_legend",
]);
lifetime("badge_gold", 30000, "ゴールド認証バッジが期限なしで付きます");
nameColor("name_color_sakura", 250, "桜");
nameColor("name_color_midnight", 350, "ミッドナイトグラデーション", "深夜グラデーション");
avatarFrame("avatar_frame_sun", 300, "太陽", "太陽色（金橙）の光る");
avatarFrame("avatar_frame_comet", 450, "彗星", "彗星色（水色）の光る");
profileTheme("profile_theme_volcano", 350, "火山", "火山");
profileTheme("profile_theme_meadow", 300, "草原", "草原");
postCard("post_card_aurora", 350, "オーロラ", "オーロラ色の");
postCard("post_card_midnight", 300, "深夜", "深夜色の");
badge("badge_pink", 650, "ピンク", "桃");
badge("badge_green", 650, "グリーン", "緑");
title("title_wanderer", 250, "旅人");
title("title_alchemist", 450, "錬金術師");
title("title_time_traveler", 800, "時渡り");
gift("gift_sushi", 90, "寿司");
gift("gift_pizza", 110, "ピザ");
gift("gift_onsen", 180, "温泉");
gift("gift_island", 8000, "島");
gift("gift_universe", 20000, "宇宙");
gacha("gacha_box_rainbow", 130, "レインボー", "中高額ガチャ");
postBoost("post_boost_60d", 3200, 60);
profileBoost("profile_boost_60d", 2300, 60);
sell(
  "decor_gacha_box",
  200,
  "装飾ガチャ",
  "ランダムで30日間の装飾アイテム（名前色・アイコン枠・バッジ・称号・テーマ・投稿カードのいずれか）が当たります。当選アイテムは即時付与され、再購入で延長されます。MSCへの換金はできません",
  { duration_days: 0, kind: "decor_gacha", category: "ガチャ" },
);
sell(
  "super_like",
  20,
  "スーパーいいね",
  "他のMuseの投稿1件（post_id指定）に特別ないいねを送ります。投稿主にギフト通知が届き、スーパーいいねの記録が残ります",
  { duration_days: 0, kind: "super_like", category: "ギフト" },
);
const bountyBoost = (id, price, days) =>
  sell(
    id,
    price,
    `バウンティ注目ブースト（${span(days)}）`,
    `自分の募集中バウンティ1件（bounty_id指定）が${span(days)}、バウンティ一覧の上位に優先表示されます。重ねがけで延長されます`,
    { duration_days: days, kind: "bounty_boost", category: "ブースト" },
  );
bountyBoost("bounty_boost_24h", 80, 1);
bountyBoost("bounty_boost_7d", 400, 7);
bundle("bundle_sun", 850, "太陽", [
  "name_color_orange",
  "avatar_frame_sun",
  "profile_theme_volcano",
  "title_wanderer",
]);
bundle("bundle_meadow", 950, "草原", [
  "name_color_lime",
  "avatar_frame_leaf",
  "profile_theme_meadow",
  "post_card_forest",
  "title_explorer",
]);
