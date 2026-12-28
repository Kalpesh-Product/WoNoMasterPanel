const mongoose = require("mongoose");

// Mongoose creates a collection for every model at startup, even unused ones. Atlas
// caps collections per cluster, so those empties eventually block real saves. Here a
// collection (with its indexes) is only created just before its first write.
// Must be loaded before any model: global plugins only reach models compiled later.
// Same approach as HostPanel's server/utils/lazyCollections.ts.
mongoose.set("autoCreate", false);
mongoose.set("autoIndex", false);

const ready = new Map();

const ensureCollection = (model, session) => {
  // shortcut: inside a transaction MongoDB creates the collection itself and its indexes
  // follow at the next startup; building them here would wait on the transaction's own lock.
  if (session?.inTransaction()) return undefined;
  const name = model.collection.name;
  let pending = ready.get(name);
  if (!pending) {
    pending = (async () => {
      const exists = await model.db.db.listCollections({ name }, { nameOnly: true }).hasNext();
      // Existing collections had their indexes built at startup.
      if (!exists) await model.createIndexes();
    })();
    ready.set(name, pending);
    pending.catch(() => ready.delete(name));
  }
  return pending;
};

mongoose.plugin((schema) => {
  schema.pre("save", async function () {
    if (this.$isSubdocument) return;
    await ensureCollection(this.constructor, this.$session());
  });
  schema.pre("insertMany", async function () {
    await ensureCollection(this);
  });
  schema.pre("bulkWrite", async function () {
    await ensureCollection(this);
  });
  schema.pre(["findOneAndUpdate", "findOneAndReplace", "updateOne", "updateMany", "replaceOne"], async function () {
    const options = this.getOptions?.() || {};
    if (options.upsert) await ensureCollection(this.model, options.session);
  });
});

/** Startup index build, limited to collections that already exist. */
async function buildExistingIndexes() {
  const collections = await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray();
  const names = new Set(collections.map((collection) => collection.name));
  await Promise.all(
    Object.values(mongoose.models)
      .filter((model) => names.has(model.collection.name))
      .map((model) =>
        model.createIndexes().catch((error) => {
          console.error(`Index build failed for ${model.collection.name}:`, error?.message || error);
        }),
      ),
  );
}

module.exports = { buildExistingIndexes };
