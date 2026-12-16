// Other tabs reload their own authorized rows. No visit or contact data crosses tabs.
const channelName = 'seapilot:fleet-certificate-visits';

function openChannel() {
  try {
    return typeof window.BroadcastChannel === 'function' ? new window.BroadcastChannel(channelName) : null;
  } catch {
    return null;
  }
}

export function onFleetCertificateVisitChange(listener: () => void) {
  const channel = openChannel();
  if (channel) channel.onmessage = listener;
  return () => channel?.close();
}

export function notifyFleetCertificateVisitChange() {
  const channel = openChannel();
  channel?.postMessage('refresh');
  channel?.close();
}
