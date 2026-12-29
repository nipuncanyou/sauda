/** Ids and seeds made on this device. */
export const randomId = (length = 24): string => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), (n) => abc[n % abc.length]).join('');
};
export const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;
