const PRODUCT_ALIASES = [
  {
    canonical: "eggplant",
    aliases: ["eggplant", "aubergine", "brinjal", "begun", "baingan", "baigan", "বেগুন"],
  },
];

function comparableProductName(value) {
  const normalized = String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
  const alias = PRODUCT_ALIASES.find(({ aliases }) => aliases.some((term) => (
    new RegExp(`(^|[^a-z0-9])${term}([^a-z0-9]|$)`, "i").test(normalized)
  )));
  return alias?.canonical || normalized;
}

module.exports = { comparableProductName };
