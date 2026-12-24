package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/coder/websocket"
	"github.com/redis/go-redis/v9"
)

// The session determines the subscription. Clients never supply a player or channel.
func streamRoom(w http.ResponseWriter, r *http.Request, db *redis.Client, playerID int64) {
	conn, err := websocket.Accept(w, r, nil)
	if err != nil {
		return
	}
	defer conn.CloseNow()
	ctx := conn.CloseRead(r.Context())
	key := fmt.Sprintf("nodewars:waiting:%d", playerID)
	sub := db.Subscribe(ctx, key)
	defer sub.Close()
	events := sub.ChannelWithSubscriptions()
	pulse := time.NewTicker(20 * time.Second)
	defer pulse.Stop()
	var expires <-chan time.Time
	for {
		select {
		case <-expires:
			return
		case <-ctx.Done():
			return
		case <-pulse.C:
			pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
			err := conn.Ping(pingCtx)
			cancel()
			if err != nil {
				return
			}
		case _, open := <-events:
			if !open {
				return
			}
			// Read after Redis confirms subscription, including on reconnect, so a
			// join between the HTTP response and the handshake cannot be missed.
			sendCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
			data, err := db.Get(sendCtx, key).Bytes()
			missing := errors.Is(err, redis.Nil)
			if missing {
				data = []byte("null")
			}
			if err == nil && expires == nil {
				var snapshot room
				if json.Unmarshal(data, &snapshot) != nil {
					cancel()
					return
				}
				expires = time.After(time.Until(snapshot.ExpiresAt))
			}
			if err == nil {
				// Use the deadline clock even when the browser clock is skewed.
				var now time.Time
				now, err = db.Time(sendCtx).Result()
				if err == nil {
					var fields map[string]json.RawMessage
					if err = json.Unmarshal(data, &fields); err == nil {
						fields["serverNow"], _ = json.Marshal(now.UnixMilli())
						data, err = json.Marshal(fields)
					}
				}
			}
			if err == nil || missing {
				err = conn.Write(sendCtx, websocket.MessageText, data)
			}
			cancel()
			if err != nil || missing {
				return
			}
		}
	}
}
