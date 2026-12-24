package main

import "github.com/redis/go-redis/v9"

// Change both player snapshots atomically and preserve the original room deadline.
var changeLobby = redis.NewScript(`
local raw = redis.call('GET', KEYS[1])
if not raw then return {404,'null'} end
local room = cjson.decode(raw)
local id = tonumber(ARGV[1])
if room.code ~= ARGV[2] or (id ~= room.ownerId and id ~= room.guestId) then
  return {409,'null'}
end
local key = 'nodewars:room:' .. room.code
local owner = 'nodewars:waiting:' .. room.ownerId
local guest = room.guestId and 'nodewars:waiting:' .. room.guestId
local ttl = redis.call('PTTL',key)
if ttl <= 0 or redis.call('GET',key) ~= raw then return {404,'null'} end
local function remove(player)
  if player and redis.call('GET',player) == raw then
    redis.call('DEL',player)
    redis.call('PUBLISH',player,'changed')
  end
end
local leaving = ARGV[3] == 'leave'
if leaving then
  remove(guest)
  if id == room.ownerId then
    remove(owner)
    redis.call('DEL',key)
    return {200,'null'}
  end
  room.guestId, room.guestName, guest = nil, nil, nil
  room.ownerReady, room.guestReady, room.status = false, false, 'waiting'
else
  if not guest or room.status ~= 'ready' then return {409,'null'} end
  local flag = id == room.ownerId and 'ownerReady' or 'guestReady'
  room[flag] = ARGV[3] == 'ready'
  if room.ownerReady and room.guestReady then room.status = 'playing' end
end
local updated = cjson.encode(room)
redis.call('SET',key,updated,'PX',ttl)
for _,player in ipairs({owner,guest}) do
  redis.call('SET',player,updated,'PX',ttl)
  redis.call('PUBLISH',player,'changed')
end
return {200,leaving and 'null' or updated}
`)
