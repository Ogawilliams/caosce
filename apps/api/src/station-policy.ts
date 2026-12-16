/** Temporary practice setting; default enforcement can be restored without data changes. */
export const browserPairingEnabled = () =>
  process.env.BROWSER_PAIRING_REQUIRED !== "false";
