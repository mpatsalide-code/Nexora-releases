const fs = require('node:fs/promises');
const { atomicWrite } = require('./credential-vault.cjs');

function createCacheSliceStore({ filePath, key, credentialVault, atomicWriter = atomicWrite }) {
  let writeQueue = Promise.resolve();

  async function read() {
    // A full-cache save can race a recent lightweight slice update. Wait for
    // earlier queued slice writes so callers never observe and re-persist a
    // stale value.
    await writeQueue;
    let payload;
    try {
      payload = await fs.readFile(filePath, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') return null;
      throw error;
    }
    const stored = { [key]: JSON.parse(payload) };
    const revealed = credentialVault
      ? await credentialVault.revealCache(stored)
      : { value: stored };
    return revealed.value[key];
  }

  function write(value) {
    const safeValue = JSON.parse(JSON.stringify(value));
    const operation = writeQueue.then(async () => {
      const protectedValue = credentialVault
        ? await credentialVault.protectCache({ [key]: safeValue })
        : { value: { [key]: safeValue } };
      await atomicWriter(filePath, JSON.stringify(protectedValue.value[key], null, 2));
      return safeValue;
    });
    writeQueue = operation.catch(() => {});
    return operation;
  }

  return { read, write };
}

module.exports = { createCacheSliceStore };
