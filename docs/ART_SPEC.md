# Pokespin 美术规范：2D 宝可梦动画赛璐璐手绘风（v5 · 62 项全独立立绘）

> **适用对象**：美术 Agent（`A01` / `A02` / `A03`） & 项目统筹  
> **目标美术风格**：**简洁明快的 2D 宝可梦动画赛璐璐手绘风**（干净粗黑线、双层硬边赛璐璐着色、色块明快、无繁杂纹理、贴近经典杉森建 & 动画质感）  
> **资产注册表**：[manifest.json](file:///c:/AI%20work/AI%20code_slot%20bound%20transplant/public/assets/manifest.json)（`v0.3.0`，共 **62 项**：48 我方独立形态 + 4 敌方 + 6 符号 + 3 UI + 1 背景）  
> **绝对红线**：**每只不同名称的宝可梦必须拥有唯一独立的官方造型立绘，严禁复用立绘、严禁与中文名称错位**（已由 `absorption.test.ts` 自动化单测守护）。

---

## 1. 7 条风格锁定铁律（保持 62 张图画风高度统一）

### 铁律 1：不可修改的风格前缀
每次生图原封不动贴在 Prompt 开头：

```text
clean 2D anime cel-shaded game sprite, strictly faithful to official Ken Sugimori and classic Pokemon anime character design, exact canon anatomy markings and posture, bold crisp uniform dark outlines (#18181B), vibrant clean flat colors with simple two-tone cel shading, minimal uncluttered detail, instant silhouette readability at 64px,
```

### 铁律 2：统一使用已通过的御三家参考图
- 风格参考图：`public/assets/style_ref/style_ref_approved_trio.png`（已裁掉被否决的第 4 只，仅保留小火龙 / 杰尼龟 / 妙蛙种子）。
- 生成**宝可梦角色立绘**时务必带上该参考图锁定粗黑描边粗细、平涂色彩与双层硬边阴影质感。
- 注意：`enemy_rattata.png` 已重绘定稿（`status: "ready"`）；仅剩 `poke_pikachu` + 33 个新增我方形态共 **34 张**待补绘。

### 铁律 3：商标词被上游拦截时的标准处理
- 本项目为个人自玩项目，优先使用标准英文官方名（如 `Vulpix` / `Gyarados` / `Exeggutor`）生图。
- **若上游模型拒绝生成某角色名（如之前 `poke_pikachu` 报 `UPSTREAM_ERROR`）**：
  - 优先尝试下表括号中的**无商标纯外观特征描述词** + `style_ref_approved_trio.png` 参考图；
  - 若连续 3 次仍被拦截，保留该条 `status: "placeholder"` 并在交接日志标明，严禁画“随便凑合的山寨生物”。

### 铁律 4：统一视角、光源与透明背景规则
- **视角**：统一 **2.5D 微俯视 3/4 侧面**。
- **光源**：统一 **左上角明快日光主光** + 单层简单硬边暗面；**禁止烘焙地面投影**（阴影由游戏引擎动态绘制）。
- **抠图**：纯白 `#FFFFFF` 平涂底生成 → 抠出真透明 Alpha PNG → 放 `#18181B` 深色底和草绿底复核无白边杂点、无裁边。

### 铁律 5：严格锁定尺寸、朝向与锚点（对齐 `manifest.json`）

| 类别 | 数量 | 已就绪 / 待补绘 | 尺寸 | 朝向 | 锚点 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 我方宝可梦（25 物种 / 48 独立形态） | 48 张 | 14 `ready` / **34 `placeholder`** | `256×256` PNG | **朝右** | `(0.5, 0.88)` |
| 敌方普通怪（小拉达 / 大岩蛇 / 阿柏怪） | 3 张 | 3 `ready` | `256×256` PNG | **朝左** | `(0.5, 0.88)` |
| Boss（暗影超梦） | 1 张 | 1 `ready` | `384×384` PNG | **朝左** | `(0.5, 0.88)` |
| 老虎机属性符号（火/水/草/电/超能/大师球） | 6 张 | 6 `ready` | `128×128` PNG | 正面居中 | `(0.5, 0.5)` |
| UI 贴图（转盘框/宝可币/生命心） | 3 张 | 3 `ready` | 见 `manifest.json` | 正面居中 | `(0.5, 0.5)` |
| 阳光道场背景 | 1 张 | 1 `ready` | `1920×1080` PNG | 横版 16:9 | `(0.5, 0.5)` |

### 铁律 6：统一负面提示词（Negative Prompt）
```text
fan art redesign, bootleg pokemon, knockoff creature, wrong anatomy, bipedal rat, invented armor, extra appendages, 3D render, realistic, photorealistic, heavy oil painting, dark muddy colors, grimdark, overly detailed, messy crosshatching, gradients blur, drop shadow, cast shadow, ground plane, floor, background scenery, text, letters, numbers, UI frame, watermark, signature, cropped limbs, multiple characters
```

### 铁律 7：文件命名与 `manifest.json` 同步
每验收通过 1 张 PNG，把 `public/assets/manifest.json` 对应条目 `status` 从 `"placeholder"` 改为 `"ready"`，**严禁改 `key`/`path`/`label`/尺寸/锚点/朝向**。

---

## 2. 已就绪资产清单（28 张 `status: "ready"`，无需重绘）

| 类别 | 已就绪 Keys |
| :--- | :--- |
| 我方火（3） | `poke_charmander`（小火龙）、`poke_charmeleon`（火恐龙）、`poke_charizard`（喷火龙） |
| 我方水（3） | `poke_squirtle`（杰尼龟）、`poke_wartortle`（卡咪龟）、`poke_blastoise`（水箭龟） |
| 我方草（3） | `poke_bulbasaur`（妙蛙种子）、`poke_ivysaur`（妙蛙草）、`poke_venusaur`（妙蛙花） |
| 我方电（2） | `poke_pichu`（皮丘）、`poke_raichu`（雷丘） |
| 我方超能（3） | `poke_abra`（凯西）、`poke_kadabra`（勇基拉）、`poke_alakazam`（胡地） |
| 敌方（4） | `enemy_rattata`（小拉达）、`enemy_onix`（大岩蛇）、`enemy_arbok`（阿柏怪）、`enemy_boss_mewtwo`（暗影超梦） |
| 符号（6） | `sym_fire`、`sym_water`、`sym_grass`、`sym_electric`、`sym_psychic`、`sym_joker` |
| UI 与背景（4） | `ui_slot_frame`、`ui_coin`、`ui_heart`、`bg_battlefield` |

---

## 3. 待补绘 34 张独立我方宝可梦 Prompt 对照表（`A02` / `A03`）

### 批次 `A02`：火 / 水 / 草（共 21 张，全朝右 `256×256`）

| Key | 官方正名 | 英文主体描述（括号内为无商标备选外观词） |
| :--- | :--- | :--- |
| `poke_vulpix` | 六尾 | `Vulpix facing right, small reddish-brown fox with curly cream head tufts and six curled orange-brown tails` |
| `poke_ninetales` | 九尾 | `Ninetales facing right, graceful cream-gold fox with glowing amber eyes, lush neck ruff, and nine sweeping golden tails with orange tips` |
| `poke_growlithe` | 卡蒂狗 | `Growlithe facing right, cute orange-and-black striped puppy with fluffy cream chest fur, head tuft, and bushy cream tail` |
| `poke_arcanine` | 风速狗 | `Arcanine facing right, noble large tiger-striped orange dog with abundant flowing cream mane, ankle tufts, and majestic fluffy tail` |
| `poke_magmar` | 鸭嘴火兽 | `Magmar facing right, red-and-yellow humanoid fire beast with duck-bill snout, forehead flame spikes, black ankle shackles, and flaming tail tip` |
| `poke_magmortar` | 鸭嘴炎兽 | `Magmortar facing right, bulky magenta-and-yellow fire cannon creature with rounded black-banded shoulders, arm cannons glowing orange, and spiky fiery head crest` |
| `poke_moltres` | 火焰鸟 | `Moltres facing right, majestic slender orange-yellow bird with long beak and blazing orange-red flame wings, tail, and head crest` |
| `poke_magikarp` | 鲤鱼王 | `Magikarp facing right, goofy bright orange carp fish with golden crown fin, wide open mouth, long cream whiskers, and stiff white fins` |
| `poke_gyarados` | 暴鲤龙 | `Gyarados facing right, fierce roaring blue serpentine sea dragon with cream segmented belly, yellow dorsal fins, flared head crest, and long blue whiskers` |
| `poke_psyduck` | 可达鸭 | `Psyduck facing right, chubby yellow duck clutching its head with both flippers, wide blank eyes, large cream flat bill, and three black head hairs` |
| `poke_golduck` | 哥达鸭 | `Golduck facing right, sleek athletic blue duck with cream duck bill, bright red forehead jewel, webbed flippers, and sharp eyes` |
| `poke_lapras` | 拉普拉斯 | `Lapras facing right, gentle light-blue plesiosaur sea creature with cream belly, spotted blue neck and flippers, small curled ears, forehead horn, and bumpy gray shell` |
| `poke_articuno` | 急冻鸟 | `Articuno facing right, elegant sky-blue ice bird with dark blue three-plume head crest, soft pale chest fluff, shimmering crystal-blue wings, and long flowing ribbon tail` |
| `poke_oddish` | 走路草 | `Oddish facing right, tiny round dark-blue plant bulb body with red eyes, small smiling mouth, two stubby feet, and five sprouting green leaves on top` |
| `poke_gloom` | 臭臭花 | `Gloom facing right, round dark-blue plant creature with droopy closed eyes, smiling mouth with a tiny drool drop, red-orange bulbous flower bud with white spots, and wilted green leaves` |
| `poke_vileplume` | 霸王花 | `Vileplume facing right, cheerful compact dark-blue plant creature under a huge wide five-petal crimson flower with bold white spots and orange center` |
| `poke_bellsprout` | 喇叭芽 | `Bellsprout facing right, slender yellow bell-shaped pitcher head with bright pink flared lips, tiny black dot eyes, thin brown vine body, and two green leaf arms` |
| `poke_weepinbell` | 口呆花 | `Weepinbell facing right, floating plump yellow pitcher plant with wide gaping pink-rimmed mouth, fierce eyes, two leafy side fins, and curled green stem hook on back` |
| `poke_victreebel` | 大食花 | `Victreebel facing right, big yellow pitcher-plant monster with large upturned gaping mouth, wide leaf lid hovering above head, two green side leaves, and long brown vine tail` |
| `poke_exeggutor` | 椰蛋树 | `Exeggutor facing right, chunky brown palm-tree creature with three expressive cream coconut heads wearing different goofy grins, two sturdy feet, and fanned green palm fronds on top` |
| `poke_celebi` | 时拉比 | `Celebi facing right, tiny cute lime-green fairy creature with onion-shaped head, curved antennae, wide bright blue eyes, and delicate translucent insect wings` |

### 批次 `A03`：电 / 超能（共 13 张，全朝右 `256×256`）

| Key | 官方正名 | 英文主体描述（括号内为无商标备选外观词） |
| :--- | :--- | :--- |
| `poke_pikachu` | 皮卡丘 | `Pikachu facing right`（**备选无商标外观词**：`cute chubby bright-yellow cartoon electric mouse facing right, standing upright on two small feet, long pointed yellow ears with crisp black tips, round bright-red cheek pouches, cute dark eyes with white shine, small mouth, brown back stripes, jagged yellow lightning-bolt tail with brown base`） |
| `poke_magnemite` | 小磁怪 | `Magnemite facing right, hovering spherical silver steel robot body with single giant round cyclops eye, three metal screws on top and sides, and two U-shaped horseshoe magnets with red-and-blue poles` |
| `poke_magneton` | 三合一磁怪 | `Magneton facing right, cluster of three hovering silver spherical robot units joined together, each with one big eye, steel screws, and horseshoe magnets with red-and-blue poles` |
| `poke_voltorb` | 霹雳电球 | `Voltorb facing right, angry round sphere creature with red upper half, white lower half, no arms or legs, and narrow fierce squinting white triangular eyes` |
| `poke_electrode` | 顽皮雷弹 | `Electrode facing right, cheeky large round sphere creature with white upper half, red lower half, bold black arched eyebrows, sharp eyes, and wide mischievous toothy grin` |
| `poke_electabuzz` | 电击兽 | `Electabuzz facing right, brawny yellow humanoid electric monster with black tiger stripes, twin rounded head antennae, bushy yellow-black tail, and clenched fists sparking slightly` |
| `poke_zapdos` | 闪电鸟 | `Zapdos facing right, fierce spiky bright-yellow thunderbird with jagged black inner wing feathers, sharp orange beak, jagged crest, and spiky lightning-like tail feathers` |
| `poke_drowzee` | 催眠貘 | `Drowzee facing right, quirky chubby tapir creature with bright yellow upper half, chocolate-brown lower half and legs, droopy trunk snout, sleepy eyes, and wiggling stubby fingers` |
| `poke_hypno` | 引梦貘人 | `Hypno facing right, tall yellow bipedal tapir sage with thick fluffy white neck ruff, curled trunk, sharp squinting eyes, holding a shiny silver ring pendulum swinging gently` |
| `poke_slowpoke` | 呆呆兽 | `Slowpoke facing right, lovable chubby pink quadruped creature with wide blunt cream snout, blank vacant expression, small curled ears, four chunky legs, and pink tail with cream tip` |
| `poke_slowbro` | 呆壳兽 | `Slowbro facing right, goofy standing pink hippo-like creature with cream striped belly, vacant smile, and a large spiral gray-brown spiky shell clamping firmly onto its tail` |
| `poke_espeon` | 太阳伊布 | `Espeon facing right, sleek lavender feline creature with large tall dark-inner ears, tufted cheek fur, bright red forehead jewel, deep violet eyes, and slender forked ribbon tail` |
| `poke_mew` | 梦幻 | `Mew facing right, adorable floating pastel-pink kitten-like psychic sprite with oversized expressive blue eyes, tiny triangular ears, short front paws, long hind feet, and a very long graceful thin curved tail` |
