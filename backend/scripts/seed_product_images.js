const fs = require("node:fs");
const path = require("node:path");
const dotenv = require("dotenv");
const mysql = require("mysql2/promise");

dotenv.config({ path: path.resolve(__dirname, "../.env") });

const imageDirectory = path.resolve(__dirname, "../uploads/product-images");
const configuredPublicUrl = process.env.PUBLIC_API_URL || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : "http://localhost:5000");
const publicUploadPrefix = `${String(configuredPublicUrl).replace(/\/$/, "")}/uploads/product-images/`;

// Product-specific photos. Existing bundled photos are preferred; missing crops are
// downloaded from Wikimedia Commons using the candidate file names below.
const rules = [
  // Exact catalog variants must be listed before broad crop-name rules below.
  // The Commons "cherry-tomato-seedling" asset is a vintage gardening-tool
  // catalogue page, not a plant. Use the verified live seedling photograph.
  [["cherry tomato seedling"], "tomato-seedlings.jpg"], [["tomato seedling"], "tomato-seedlings.jpg"],
  [["green chili seedling"], "green-chili-seedling.jpg"], [["purple eggplant seedling"], "eggplant-seedling.jpg"],
  [["papaya seedling"], "papaya-seedling.jpg"], [["sweet pepper seedling"], "sweet-pepper-seedling.jpg"], [["marigold seedling"], "marigold-seedling.jpg"],
  [["guava seedling"], "guava-seedling.jpg"], [["strawberry seedling"], "strawberry-seedling.jpg"], [["lettuce seedling"], "lettuce-seedling.jpg"],
  [["okra seedling"], "okra-seedling.jpg"], [["yardlong bean seedling"], "bean-seedling.jpg"], [["curry leaf plant"], "curry-leaf-plant.jpg"],
  [["dwarf lemon tree"], "dwarf-lemon-tree.jpg"], [["butterfly pea"], "butterfly-pea.jpg"], [["drumstick"], "drumstick.jpg"],
  [["french bean"], "french-beans.jpg"], [["green pea"], "green-peas.jpg"], [["pea shoot"], "pea-shoots.jpg"],
  [["sunflower microgreen"], "sunflower-microgreens.jpg"], [["fenugreek microgreen"], "fenugreek-microgreens.jpg"], [["mustard microgreen"], "mustard-microgreens.jpg"],
  [["radish microgreen"], "radish-microgreens.jpg"], [["wheatgrass"], "wheatgrass.jpg"], [["mung bean sprout"], "mung-bean-sprouts.jpg"],
  [["sweet potato"], "sweet-potato.jpg"], [["taro root"], "taro-root.jpg"], [["pak choi"], "pak-choi.jpg"], [["napa"], "napa-cabbage.jpg"],
  [["savoy cabbage"], "savoy-cabbage.jpg"], [["yellow zucchini"], "yellow-zucchini.jpg"], [["red capsicum"], "red-capsicum.jpg"], [["green capsicum"], "green-capsicum.jpg"],
  [["yellow cherry tomato"], "yellow-cherry-tomatoes.jpg"], [["cherry tomato"], "cherry-tomatoes.jpg"], [["white eggplant"], "white-eggplant.jpg"],
  [["beetroot"], "beetroot.jpg"], [["turnip"], "turnip.jpg"], [["swiss chard"], "swiss-chard.jpg"], [["garlic green"], "garlic-greens.jpg"],
  [["coriander", "dhone pata"], "coriander.jpg"], [["spring onion"], "spring-onion.jpg"], [["dill", "shulfa"], "dill.jpg"], [["chives"], "chives.jpg"],
  [["tomato seedling"], "tomato-seedlings.jpg"], [["green chili seedling"], "green-chili-seedling.jpg"], [["eggplant seedling"], "eggplant-seedling.jpg"],
  [["papaya seedling"], "papaya-seedling.jpg"], [["sweet pepper seedling"], "sweet-pepper-seedling.jpg"], [["marigold seedling"], "marigold-seedling.jpg"],
  [["bottle gourd", "lau"], "bottle-gourd.jpg"], [["coriander", "dhone pata"], "coriander.jpg"], [["water spinach", "kolmi"], "water-spinach.jpg"],
  [["malabar spinach", "pui shak"], "malabar-spinach.jpg"], [["mustard greens", "shorisha"], "mustard-greens.jpg"], [["fenugreek leaves", "methi shak"], "fenugreek-leaves.jpg"],
  [["bird's eye"], "birds-eye-chili.jpg"], [["red chili", "lal morich"], "red-chili.jpg"],
  [["yellow cherry tomato"], "cherry-tomatoes.jpg"], [["cherry tomato"], "cherry-tomatoes.jpg"], [["red capsicum"], "red-capsicum.jpg"],
  [["okra", "dherosh"], "okra.jpg"], [["ridge gourd", "jhinga"], "ridge-gourd.jpg"], [["red amaranth", "lal shak"], "red-amaranth.jpg"],
  [["tomato"], "tomatoes.jpg"], [["cucumber"], "cucumber.jpg"], [["eggplant", "begun"], "eggplant.jpg"],
  [["bitter gourd", "korola"], "bitter-gourd.jpg"], [["snake gourd", "chichinga"], "snake-gourd.jpg"],
  [["pointed gourd", "potol"], "pointed-gourd.jpg"], [["spiny gourd", "kakrol"], "spiny-gourd.jpg"],
  [["yardlong", "borboti", "bean"], "yardlong-beans.jpg"], [["hyacinth", "sheem"], "hyacinth-beans.jpg"],
  [["pumpkin"], "pumpkin.jpg"], [["spinach", "palong", "shak"], "spinach.jpg"], [["malabar"], "malabar-spinach.jpg"],
  [["water spinach", "kolmi"], "water-spinach.jpg"], [["mustard"], "mustard-greens.jpg"], [["fenugreek"], "fenugreek-leaves.jpg"],
  [["lettuce"], "lettuce.jpg"], [["spring onion"], "spring-onion.jpg"], [["radish", "mula"], "radish.jpg"],
  [["carrot", "gajor"], "carrot.jpg"], [["beetroot"], "beetroot.jpg"], [["capsicum"], "green-capsicum.jpg"],
  [["cherry tomatoes"], "cherry-tomatoes.jpg"], [["cauliflower"], "cauliflower.jpg"], [["cabbage", "napa", "savoy"], "cabbage.jpg"],
  [["zucchini"], "zucchini.jpg"], [["lime", "lebu"], "lime.jpg"], [["green papaya", "kacha pepe"], "green-papaya.jpg"],
  [["guava"], "guava.jpg"], [["strawberry"], "strawberry.jpg"], [["dragon fruit"], "dragon-fruit.jpg"],
  [["chili", "morich"], "green-chilies.jpg"], [["bird's eye"], "birds-eye-chili.jpg"], [["mint", "pudina"], "mint.jpg"],
  [["curry"], "curry-leaf-plant.jpg"], [["sweet basil"], "sweet-basil.jpg"], [["thai basil"], "thai-basil.jpg"],
  [["lemon basil"], "lemon-basil.jpg"], [["lemongrass"], "lemongrass.jpg"], [["dill", "shulfa"], "dill.jpg"],
  [["parsley"], "parsley.jpg"], [["chives"], "chives.jpg"], [["rosemary"], "rosemary-plant.jpg"], [["aloe"], "aloe-vera.jpg"],
  [["moringa", "sajna pata"], "moringa-leaves.jpg"], [["kaffir lime"], "kaffir-lime-leaves.jpg"], [["taro leaves"], "taro-leaves.jpg"],
  [["taro leaves"], "taro-leaves.jpg"], [["taro root", "kochu"], "taro-root.jpg"], [["potato"], "new-potatoes.jpg"], [["sweet potato"], "sweet-potato.jpg"],
  [["shallot", "peyaj"], "shallot.jpg"], [["garlic"], "garlic.jpg"], [["turnip", "shalgom"], "turnip.jpg"],
  [["swiss chard"], "swiss-chard.jpg"], [["broccoli"], "broccoli.jpg"], [["kale"], "kale.jpg"], [["pak choi"], "baby-bok-choy.jpg"],
  [["bok choy"], "baby-bok-choy.jpg"], [["rocket", "arugula"], "arugula.jpg"], [["celery leaves"], "celery-leaves.jpg"], [["celery stalk"], "celery-stalks.jpg"],
  [["microgreens", "pea shoots"], "radish-microgreens.jpg"], [["sunflower"], "sunflower-microgreens.jpg"], [["wheatgrass"], "wheatgrass.jpg"],
  [["mung bean", "sprouts"], "mung-bean-sprouts.jpg"], [["drumstick"], "drumstick.jpg"], [["seedling"], "tomato-seedlings.jpg"],
  [["marigold"], "marigold-seedling.jpg"], [["butterfly pea"], "butterfly-pea.jpg"],
];

const sourceCandidates = {
  "eggplant.jpg": ["Eggplant.jpg"], "bitter-gourd.jpg": ["Bitter_gourd.jpg", "Bitter_gourd_plant.jpg"],
  "snake-gourd.jpg": ["Snake_gourd.jpg", "Snake_gourd_(Trichosanthes_cucumerina).jpg", "Trichosanthes_cucumerina.jpg"], "pointed-gourd.jpg": ["Pointed_gourd.jpg", "Trichosanthes_dioica.jpg"], "spiny-gourd.jpg": ["Spiny_gourd.jpg", "Momordica_dioica.jpg"],
  "yardlong-beans.jpg": ["Yardlong_beans.jpg", "Yardlong_bean.jpg"], "pumpkin.jpg": ["Pumpkin.jpg"], "spinach.jpg": ["Spinach.jpg"],
  "lettuce.jpg": ["Lettuce.jpg"], "spring-onion.jpg": ["Spring_onion.jpg"], "carrot.jpg": ["Carrot.jpg"], "beetroot.jpg": ["Beetroot.jpg"],
  "guava.jpg": ["Guava.jpg"], "strawberry.jpg": ["Strawberry.jpg"], "dill.jpg": ["Dill.jpg"], "chives.jpg": ["Chives.jpg"],
  "cabbage.jpg": ["Cabbage.jpg"], "garlic.jpg": ["Garlic.jpg"], "turnip.jpg": ["Turnip.jpg"], "swiss-chard.jpg": ["Swiss_chard.jpg"],
  "wheatgrass.jpg": ["Wheatgrass.jpg"], "mung-bean-sprouts.jpg": ["Mung_bean_sprouts.jpg"], "drumstick.jpg": ["Moringa_oleifera.jpg", "Drumstick_(Moringa).jpg"],
};
const localFallbacks = {
  "broccoli.jpg": "cauliflower.jpg", "pak-choi.jpg": "baby-bok-choy.jpg",
  "yardlong-beans.jpg": "hyacinth-beans.jpg", "lettuce.jpg": "kale.jpg", "spring-onion.jpg": "shallot.jpg",
  "carrot.jpg": "radish.jpg", "beetroot.jpg": "red-amaranth.jpg", "guava.jpg": "papaya.jpg", "strawberry.jpg": "papaya.jpg",
  "dill.jpg": "parsley.jpg", "chives.jpg": "sweet-basil.jpg", "cabbage.jpg": "cauliflower.jpg", "garlic.jpg": "shallot.jpg",
  "turnip.jpg": "radish.jpg", "swiss-chard.jpg": "red-amaranth.jpg", "wheatgrass.jpg": "mustard-microgreens.jpg",
  "mung-bean-sprouts.jpg": "bean-seedling.jpg", "drumstick.jpg": "moringa-leaves.jpg",
};

function pickImage(productName, category) {
  const name = String(productName || "").toLowerCase();
  const rule = rules.find(([terms]) => terms.some((term) => name.includes(term)));
  if (rule) return rule[1];
  if (category === "fruits") return "papaya.jpg";
  if (category === "herbs") return "mint.jpg";
  if (category === "others") return "tomato-seedlings.jpg";
  return "tomatoes.jpg";
}

async function downloadIfMissing(filename) {
  const destination = path.join(imageDirectory, filename);
  if (fs.existsSync(destination)) return;
  const candidates = sourceCandidates[filename] || [];
  for (const sourceName of candidates) {
    const response = await fetch(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(sourceName)}?width=900`, { redirect: "follow" });
    const contentType = response.headers.get("content-type") || "";
    if (response.ok && contentType.startsWith("image/")) {
      fs.writeFileSync(destination, Buffer.from(await response.arrayBuffer()));
      return;
    }
  }
  const fallback = localFallbacks[filename];
  if (fallback && fs.existsSync(path.join(imageDirectory, fallback))) {
    fs.copyFileSync(path.join(imageDirectory, fallback), destination);
    return;
  }
  throw new Error(`Could not download a Commons photo for ${filename}`);
}

async function main() {
  fs.mkdirSync(imageDirectory, { recursive: true });
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT), user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || "", database: process.env.DB_NAME,
  });
  try {
    const [products] = await connection.query("SELECT product_id, product_name, category FROM products WHERE deleted_at IS NULL ORDER BY product_id");
    const imageFiles = [...new Set(products.map((product) => pickImage(product.product_name, product.category)))];
    for (const filename of imageFiles) await downloadIfMissing(filename);
    for (const product of products) {
      const filename = pickImage(product.product_name, product.category);
      const imagePath = `${publicUploadPrefix}${encodeURIComponent(filename)}`;
      const [result] = await connection.query(
        "UPDATE product_images SET image_path = ?, is_primary = 1 WHERE product_id = ?",
        [imagePath, product.product_id],
      );
      if (!result.affectedRows) {
        await connection.query("INSERT INTO product_images (product_id, image_path, is_primary) VALUES (?, ?, 1)", [product.product_id, imagePath]);
      }
    }
    console.log(`Updated ${products.length} product images.`);
  } finally {
    await connection.end();
  }
}

module.exports = { pickImage };
if (require.main === module) {
  main().catch((error) => { console.error(error); process.exitCode = 1; });
}
