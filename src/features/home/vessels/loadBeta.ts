// Only fetch the route code on intent. All roster and DPR reads stay in the
// mounted page, after authentication and the shell's permissions checks.
export const loadBeta = () => import('./SeaPilotBetaPage');
export function preloadBeta() {
  void loadBeta().catch(() => { /* The router handles errors on navigation. */ });
}
