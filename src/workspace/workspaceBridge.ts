const CHANNEL_NAME = 'rpg-slime-phase1-workspace';

export type WorkspaceBridgeMessage =
  | {
      type: 'snapshot';
      source: string;
      payload: unknown;
    }
  | {
      type: 'request_snapshot';
      source: string;
    }
  | {
      type: 'close_popouts';
      source: string;
    };

export function createWorkspaceBridge(onMessage?: (message: WorkspaceBridgeMessage) => void) {
  if (!('BroadcastChannel' in window)) {
    return {
      available: false,
      post: () => undefined,
      close: () => undefined,
    };
  }

  const channel = new BroadcastChannel(CHANNEL_NAME);
  if (onMessage) {
    channel.onmessage = (event) => {
      const message = event.data as WorkspaceBridgeMessage;
      if (message && typeof message === 'object' && 'type' in message && 'source' in message) {
        onMessage(message);
      }
    };
  }

  return {
    available: true,
    post: (message: WorkspaceBridgeMessage) => channel.postMessage(message),
    close: () => channel.close(),
  };
}
