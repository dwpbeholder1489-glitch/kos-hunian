// Polling remains available when Realtime cannot start. A fresh topic also avoids
// reusing a channel whose asynchronous removal has not yet finished.
let nextSubscription = 0;

export function subscribeChatUpdates(client, topic, onUpdate, conversationId) {
  let channel;
  let active = true;
  function stop() {
    active = false;
    if (!channel) return;
    const previous = channel;
    channel = null;
    try {
      Promise.resolve(client.removeChannel(previous)).catch(() => {});
    } catch {
      // The channel may already have been closed by the transport.
    }
  }
  try {
    channel = client.channel(topic + ':' + ++nextSubscription);
    channel.on('postgres_changes', {
      event: '*', schema: 'public', table: 'cx_room_updates',
      ...(conversationId ? { filter: 'conversation_id=eq.' + conversationId } : {}),
    }, () => { if (active) onUpdate(); }).subscribe();
  } catch {
    stop();
  }
  return stop;
}
