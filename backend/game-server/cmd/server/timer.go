package main

import (
	"context"
	"log"
	"time"

	"github.com/redis/go-redis/v9"
)

// Moves and timeouts use the same Redis clock and atomic snapshot update.
const timerHelpers = `
local queue = 'nodewars:deadlines'
local clock = redis.call('TIME')
local now = tonumber(clock[1])*1000 + math.floor(tonumber(clock[2])/1000)
local function advance(room,expired)
  local m = room.match
  m.turn = m.turn + 1
  m.activeId = m.activeId == room.ownerId and room.guestId or room.ownerId
  m.timedOut = expired
end
local function save(room,key,ttl)
  if room.status == 'playing' then
    room.match.deadline = now + 5000
    redis.call('ZADD',queue,room.match.deadline,key)
  end
  local updated = cjson.encode(room)
  redis.call('SET',key,updated,'PX',ttl)
  local function notify(id)
    local player = 'nodewars:waiting:' .. id
    redis.call('SET',player,updated,'PX',ttl)
    redis.call('PUBLISH',player,'changed')
  end
  notify(room.ownerId)
  if room.guestId then notify(room.guestId) end
  return updated
end
`

var expireTurns = redis.NewScript(timerHelpers + `
local due = redis.call('ZRANGEBYSCORE',queue,'-inf',now,'LIMIT',0,64)
for _,key in ipairs(due) do
  local ttl = redis.call('PTTL',key)
  if ttl <= 0 then
    redis.call('ZREM',queue,key)
  else
    local room = cjson.decode(redis.call('GET',key))
    if room.status ~= 'playing' or not room.match then
      redis.call('ZREM',queue,key)
    elseif room.match.deadline <= now then
      advance(room,true)
      save(room,key,ttl)
    else
      redis.call('ZADD',queue,room.match.deadline,key)
    end
  end
end
return #due
`)

func runTimers(ctx context.Context, db *redis.Client) {
	tick := time.NewTicker(100 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			if err := expireTurns.Run(ctx, db, nil).Err(); err != nil && ctx.Err() == nil {
				log.Printf("turn timer: %v", err)
			}
		}
	}
}
