using System.Collections.Concurrent;
using System.Text.Json;
using System.Threading.Channels;

namespace XPost.WebAPI.Realtime;

public sealed record SocialRealtimeEvent(
    string Source,
    string Object,
    string? Field,
    string? PageId,
    DateTime ReceivedAtUtc,
    JsonElement Payload);

public sealed class SocialRealtimeBroadcaster
{
    private readonly ConcurrentDictionary<Guid, Channel<SocialRealtimeEvent>> _subscribers = new();

    public (Guid Id, ChannelReader<SocialRealtimeEvent> Reader) Subscribe()
    {
        var id = Guid.NewGuid();
        var channel = Channel.CreateUnbounded<SocialRealtimeEvent>(new UnboundedChannelOptions
        {
            SingleReader = true,
            SingleWriter = false
        });
        _subscribers[id] = channel;
        return (id, channel.Reader);
    }

    public void Unsubscribe(Guid id)
    {
        if (_subscribers.TryRemove(id, out var channel))
        {
            channel.Writer.TryComplete();
        }
    }

    public async Task BroadcastAsync(SocialRealtimeEvent evt)
    {
        foreach (var subscriber in _subscribers.ToArray())
        {
            if (!await subscriber.Value.Writer.WaitToWriteAsync())
            {
                Unsubscribe(subscriber.Key);
                continue;
            }

            if (!subscriber.Value.Writer.TryWrite(evt))
            {
                Unsubscribe(subscriber.Key);
            }
        }
    }
}
